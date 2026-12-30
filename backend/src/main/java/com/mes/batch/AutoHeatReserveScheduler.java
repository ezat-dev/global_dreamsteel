package com.mes.batch;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;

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
 * 자동승온 예약 — 지금 시각이 자동승온 화면의 설정 시간과 같으면 PLC 시작 신호를 1, 아니면 0으로 둔다.
 *
 * <p>
 * 설정 시간은 PLC로 보내지 않는다(2026-12-28 사용자 지정). 웹 설정 테이블
 * scada_setting의 {@value #SETTING_KEY}에 'yyyy-MM-dd HH:mm'으로 두고(비어 있으면 예약 없음),
 * 이 스케줄러가 1초마다 지금 시각(분까지)과 비교해 같으면 1, 다르면 0을 자동승온 폴더의
 * {@value #START_TAG}(M553)에 둔다(2026-12-30 사용자 지정). 그래서 1은 설정한 그 1분 동안만 켜지고,
 * 그 사이 예약을 지우거나 다른 시각으로 바꾸면 다음 초에 바로 0이 된다.
 * </p>
 *
 * <p>
 * PLC에는 값이 바뀔 때만 쓴다 — 마지막으로 보낸 값({@code lastSent})을 메모리에 들고 있다가 다를 때만.
 * 서버가 켜진 뒤 처음 한 번은 모르니 그때의 값(보통 0)을 한 번 쓴다 — 1인 채로 재시작돼도 0으로 돌아온다.
 * 쓰기가 실패하면 {@code lastSent}를 바꾸지 않아 다음 초에 다시 보낸다.
 * </p>
 *
 * <p>
 * 화면이 아니라 서버가 하는 이유: 예약해 두고 화면을 떠나거나 로그인 유지시간이 지나 로그인
 * 화면으로 넘어가도 예약은 지켜져야 한다. 태블릿 여러 대가 같은 화면을 켜 두었을 때
 * 신호가 여러 번 나가는 일도 없다.
 * </p>
 *
 * <p>
 * 지난 뒤에도 설정 시간은 비우지 않는다 — 화면에 마지막 예약 시각이 남아 있게(2026-12-29 사용자 요청).
 * 지난 시각은 지금과 같아질 일이 없으니 다시 1이 나가지 않는다. 새 예약은 늘 지금 이후 시각이다
 * (updateSetting이 막는다). 서버가 그 1분 동안 꺼져 있었으면 그 예약은 나가지 않는다.
 * </p>
 *
 * <p>
 * scada.auto-heat-reserve.enabled가 false면 이 스케줄러가 아예 만들어지지 않는다. 서버 PC만 켠다 —
 * 개발 PC가 서버의 C#을 보고 있을 때 같이 돌면 서로 다른 값을 쓸 수 있다.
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

    @Autowired
    private ScadaService scadaService;

    /** 마지막으로 M553에 쓴 값("0"/"1") — null이면 서버가 켜진 뒤 아직 안 썼다 */
    private String lastSent;

    @Scheduled(fixedDelay = 1000)
    public void check() {
        String value;
        try {
            value = scadaService.getSettingValue(SETTING_KEY);
        } catch (RuntimeException e) {
            // DB가 잠깐 안 될 때 — 지금 값을 그대로 두고 다음 초에 다시 본다
            log.warn("자동승온 예약 조회 실패", e);
            return;
        }
        value = value == null ? "" : value.trim();

        boolean on = false;
        if (!value.isEmpty()) {
            try {
                LocalDateTime reserveAt = LocalDateTime.parse(value, FORMAT);
                // 분까지만 비교한다
                on = reserveAt.equals(LocalDateTime.now(ZONE).truncatedTo(ChronoUnit.MINUTES));
            } catch (DateTimeParseException e) {
                // 화면·updateSetting이 형식을 막으니 DB를 직접 고친 경우뿐이다 — 지운다
                log.warn("자동승온 예약 시각 형식 오류 '{}' — 예약을 지웁니다", value);
                clear();
            }
        }

        String want = on ? "1" : "0";
        if (want.equals(lastSent)) {
            return;
        }
        try {
            write(want);
            lastSent = want;
            log.info("자동승온 예약 {} — {}에 {}을 보냈습니다", value.isEmpty() ? "(없음)" : value, START_TAG, want);
        } catch (RuntimeException e) {
            // lastSent를 바꾸지 않는다 — 다음 초에 다시 보낸다
            log.warn("자동승온 예약 — {}에 {} 쓰기 실패, 다시 시도합니다: {}", START_TAG, want, e.getMessage());
        }
    }

    /** M553에 값을 쓴다 — 제어 로그에 '자동승온 예약'으로 남는다 */
    private void write(String sendValue) {
        ScadaUser w = new ScadaUser();
        w.setFolderId(FOLDER_ID);
        w.setTagName(START_TAG);
        w.setSendValue(sendValue);
        w.setWriteLog(true);
        w.setUserName(LOG_USER);
        scadaService.writeTag(w);
    }

    /** 형식이 틀린 값만 비운다 — 정상 예약은 지난 뒤에도 화면에 남긴다 */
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
