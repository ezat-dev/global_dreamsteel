package com.mes.batch;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.mes.domain.scada.ScadaSetting;
import com.mes.domain.scada.ScadaUser;
import com.mes.service.scada.ScadaService;

/**
 * 자동승온 예약 — 자동승온 화면에서 정한 설정 시간이 지나면 PLC에 시작 신호를 한 번 보낸다.
 *
 * <p>
 * 설정 시간은 PLC로 보내지 않는다(2026-12-28 사용자 지정). 웹 설정 테이블
 * scada_setting의 {@value #SETTING_KEY}에 'yyyy-MM-dd HH:mm'으로 두고(비어 있으면 예약 없음),
 * 이 스케줄러가 1초마다 보다가 지금 시각이 설정 시간 + 1초를 넘으면
 * 자동승온 폴더의 {@value #START_TAG}(M553)에 1을 쓴다. 보내는 값은 1뿐이다(0으로 되돌리지 않는다).
 * </p>
 *
 * <p>
 * 화면이 아니라 서버가 하는 이유: 예약해 두고 화면을 떠나거나 로그인 유지시간이 지나 로그인
 * 화면으로 넘어가도 예약은 지켜져야 한다. 태블릿 여러 대가 같은 화면을 켜 두었을 때
 * 신호가 여러 번 나가는 일도 없다.
 * </p>
 *
 * <p>
 * 한 번 보내면(성공하면) 설정을 비운다 — 같은 예약이 두 번 나가지 않게. 쓰기가 실패하면 비우지 않고
 * 다음 초에 다시 보낸다. 다만 설정 시간 + 1초에서 {@link #LATE_LIMIT_SEC}초가 지나도록 못 보냈으면
 * (서버가 꺼져 있었거나 C#이 계속 응답하지 않으면) 보내지 않고 비운다 — 한참 지나서 예고 없이
 * 승온이 시작되는 쪽이 더 위험하다.
 * </p>
 *
 * <p>
 * scada.auto-heat-reserve.enabled가 false면 이 스케줄러가 아예 만들어지지 않는다. 서버 PC만 켠다 —
 * 개발 PC가 서버의 C#을 보고 있을 때 같이 돌면 신호가 두 번 나갈 수 있다.
 * </p>
 */
@Component
@ConditionalOnProperty(prefix = "scada.auto-heat-reserve", name = "enabled", havingValue = "true")
public class AutoHeatReserveScheduler {

    private static final Logger log = LoggerFactory.getLogger(AutoHeatReserveScheduler.class);

    /** scada_setting의 키 — 화면(AutoHeatPage)과 updateSetting의 검사도 이 이름을 쓴다 */
    public static final String SETTING_KEY = "auto_heat_reserve_at";

    /** 값 형식 — 화면이 보내는 형식 그대로 */
    public static final DateTimeFormatter FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    public static final ZoneId ZONE = ZoneId.of("Asia/Seoul");

    /** 자동승온 화면 폴더(ez_scada.folders.id) — AutoHeatPage의 AH_FOLDER_ID와 같아야 한다 */
    private static final String FOLDER_ID = "14";

    /** 예약 시작 신호 태그(M553) */
    private static final String START_TAG = "auto_heat_reserve_start_cmd";

    /** 제어 로그(scada_log)에 남을 이름 — 사람이 아니라 예약이 보냈다는 표시 */
    private static final String LOG_USER = "자동승온 예약";

    /** 설정 시간 + 1초에서 이만큼 지나면 보내지 않고 예약을 버린다 */
    private static final long LATE_LIMIT_SEC = 60;

    @Autowired
    private ScadaService scadaService;

    @Scheduled(fixedDelay = 1000)
    public void check() {
        String value;
        try {
            value = scadaService.getSettingValue(SETTING_KEY);
        } catch (RuntimeException e) {
            // DB가 잠깐 안 될 때 — 다음 초에 다시 본다
            log.warn("자동승온 예약 조회 실패", e);
            return;
        }
        if (value == null || value.isBlank()) {
            return;
        }

        LocalDateTime reserveAt;
        try {
            reserveAt = LocalDateTime.parse(value.trim(), FORMAT);
        } catch (DateTimeParseException e) {
            // 화면·updateSetting이 형식을 막으니 DB를 직접 고친 경우뿐이다 — 버린다
            log.warn("자동승온 예약 시각 형식 오류 '{}' — 예약을 지웁니다", value);
            clear();
            return;
        }

        LocalDateTime fireAt = reserveAt.plusSeconds(1);
        LocalDateTime now = LocalDateTime.now(ZONE);
        if (now.isBefore(fireAt)) {
            return;
        }

        if (now.isAfter(fireAt.plusSeconds(LATE_LIMIT_SEC))) {
            log.warn("자동승온 예약 {} — {}초 넘게 지나 보내지 않고 지웁니다(지금 {})",
                    value, LATE_LIMIT_SEC, now.format(FORMAT));
            clear();
            return;
        }

        ScadaUser write = new ScadaUser();
        write.setFolderId(FOLDER_ID);
        write.setTagName(START_TAG);
        write.setSendValue("1");
        write.setWriteLog(true);
        write.setUserName(LOG_USER);
        try {
            scadaService.writeTag(write);
            log.info("자동승온 예약 {} — {}에 1을 보냈습니다", value, START_TAG);
            clear();
        } catch (RuntimeException e) {
            // 비우지 않는다 — 다음 초에 다시 보낸다(LATE_LIMIT_SEC까지)
            log.warn("자동승온 예약 {} — {} 쓰기 실패, 다시 시도합니다: {}", value, START_TAG, e.getMessage());
        }
    }

    private void clear() {
        ScadaSetting s = new ScadaSetting();
        s.setSettingKey(SETTING_KEY);
        s.setSettingValue("");
        s.setUpdateUser(LOG_USER);
        try {
            scadaService.updateSetting(s);
        } catch (RuntimeException e) {
            log.error("자동승온 예약 지우기 실패", e);
        }
    }
}
