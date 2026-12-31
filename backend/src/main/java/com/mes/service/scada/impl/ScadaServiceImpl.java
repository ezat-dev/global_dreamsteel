package com.mes.service.scada.impl;

import java.net.SocketTimeoutException;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.multipart.MultipartFile;

import com.mes.common.exception.BusinessException;
import com.mes.common.exception.ErrorCode;
import com.mes.dao.scada.ScadaDao;
import com.mes.domain.scada.ScadaAlarm;
import com.mes.domain.scada.ScadaSetting;
import com.mes.domain.scada.ScadaTrend;
import com.mes.domain.scada.ScadaUser;
import com.mes.service.scada.AlarmFileStorage;
import com.mes.service.scada.ScadaService;

@Service
public class ScadaServiceImpl implements ScadaService {

    private static final Logger log = LoggerFactory.getLogger(ScadaServiceImpl.class);

    /*
     * 쓰기 실패 사유 — scada_log.fail_reason에 이 문구 그대로 들어간다.
     *
     * 예외 메시지를 그대로 넣지 않는다. 원문은 URL과 중첩 예외가 붙은 긴 문장이라
     * 로그 화면에서 "연결 실패만 모아 보기" 같은 것이 안 된다. 분류는 여기서 정하고,
     * 원문은 화면 안내 문구에만 붙여 보낸다(저장하지 않는다).
     *
     * 문구를 고치면 이미 쌓인 로그와 갈라진다 — 화면 필터도 같이 봐야 한다.
     */
    private static final String FAIL_CONNECT = "연결 실패"; // C# 꺼져있거나 네트워크 끊김, 주소 다름, 5050 포트 안 열림 등
    private static final String FAIL_TIMEOUT = "응답 시간 초과"; // C#이 2초 안에 응답을 못 줌, C# 멈춤
    private static final String FAIL_SERVER = "서버 오류"; // C# 서버오류
    private static final String FAIL_REJECT = "쓰기 거부"; // folders_tags에 태그 없음, 쓰기 금지 영역, MC 프로토콜 오류
    private static final String FAIL_EMPTY = "응답 없음"; // 200 반환하는데 비어있음, C# 버그

    @Autowired
    private ScadaDao scadaDao;

    /** C#(PlcApiServer) 호출용. 타임아웃 2초로 등록되어 있다 — RestTemplateConfig 참고. */
    @Autowired
    private RestTemplate restTemplate;

    /** C# 서버 주소. application.yml의 plc-api.base-url (기본 http://localhost:5050). */
    @Value("${plc-api.base-url}")
    private String plcApiBaseUrl;

    /** 알람 첨부 파일 폴더 — 파일을 두고 꺼내는 일만 한다(DB는 여기서 다룬다) */
    @Autowired
    private AlarmFileStorage alarmFileStorage;

    @Override
    public ScadaUser getUser(ScadaUser param) {
        if (param == null
                || param.getUserPassword() == null || param.getUserPassword().isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "비밀번호를 입력해주세요.");
        }

        ScadaUser user = scadaDao.getUser(param);
        if (user == null) {
            // 아이디가 없는 건지 비밀번호가 틀린 건지는 구분해서 알려주지 않는다(계정 존재 여부 노출 방지).
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "비밀번호가 일치하지 않습니다.");
        }
        return user;
    }

    @Override
    public List<ScadaAlarm> getAlarmList(ScadaAlarm scadaAlarm) {
        return scadaDao.getAlarmList(scadaAlarm);
    }

    @Override
    public List<ScadaTrend> getTrend(ScadaTrend scadaTrend) {
        return scadaDao.getTrend(scadaTrend);
    }

    @Override
    public List<ScadaAlarm> getLogList(ScadaAlarm scadaAlarm) {
        return scadaDao.getLogList(scadaAlarm);
    }

    @Override
    public boolean insertUser(ScadaUser scadaUser) {
        return scadaDao.insertUser(scadaUser);
    }

    @Override
    public ScadaUser getId(ScadaUser scadaUser) {
        return scadaDao.getId(scadaUser);
    }

    @Override
    public List<ScadaUser> getUserList(ScadaUser scadaUser) {
        return scadaDao.getUserList(scadaUser);
    }

    @Override
    public boolean updateUser(ScadaUser scadaUser) {
        return scadaDao.updateUser(scadaUser);
    }

    @Override
    public List<ScadaAlarm> getAlarmTagList(ScadaAlarm scadaAlarm) {
        return scadaDao.getAlarmTagList(scadaAlarm);
    }

    /**
     * 태그에 값을 쓰고, 성공했을 때만 제어 로그를 남긴다.
     *
     * <p>
     * 쓰기와 로그를 한 메서드에 둔 이유: 컨트롤러에서 두 번 나눠 부르면 다른 화면이
     * 쓰기를 호출할 때 그 순서를 또 적어야 하고, 한 곳에서 빼먹으면 로그가 조용히 안 남는다.
     * </p>
     */
    // getForObject에 Map.class를 넘기면 제네릭이 지워진 Map으로 와서 나는 경고다.
    // C# 응답 형태가 정해져 있어(success/name/address/value) 별도 DTO를 두지 않았다.
    @SuppressWarnings("unchecked")
    @Override
    public boolean writeTag(ScadaUser scadaUser) {
        if (scadaUser == null
                || scadaUser.getFolderId() == null || scadaUser.getFolderId().isBlank()
                || scadaUser.getTagName() == null || scadaUser.getTagName().isBlank()
                || scadaUser.getSendValue() == null || scadaUser.getSendValue().isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "folderId, tagName, sendValue는 필수입니다.");
        }

        /*
         * {f}/{n}/{v} 자리에 인수가 순서대로 들어가고 URL 인코딩도 RestTemplate이 처리한다 —
         * 태그 이름을 직접 문자열로 붙이면 특수문자가 들어갔을 때 깨진다.
         *
         * 실수 태그(realTag)는 C#의 다른 주소로 간다 — 테이블(real_folders_tags)이 따로이고, 워드 두 개를
         * IEEE 754 실수로 바꿔 쓴다. 응답 모양(success/address/error)은 정수 쪽과 같다.
         * C#은 실수 쓰기를 서버 PC에서 온 요청만 받는데(RealTagWriteGuard), 이 자바가 같은 PC에서
         * localhost로 부르므로 통과한다 — 태블릿이 C#을 직접 부르면 막힌다.
         */
        String url = plcApiBaseUrl
                + (Boolean.TRUE.equals(scadaUser.getRealTag())
                        ? "/api/admin/realtags/write/by-name"
                        : "/api/foldertag/write/by-name")
                + "?folderId={f}&name={n}&value={v}";

        /*
         * 실패해도 로그를 남겨야 하므로 여기서 바로 예외를 던지지 않는다. 사유를 변수에 모아
         * 두고, 로그를 남긴 뒤 맨 끝에서 던진다 — 그래야 성공·실패가 같은 자리에서 기록된다.
         */
        Map<String, Object> res = null;
        String failReason = null; // 로그에 남길 분류(위 상수 중 하나)
        String failDetail = null; // 화면에만 붙일 원문 — 저장하지 않는다

        try {
            res = restTemplate.getForObject(url, Map.class,
                    scadaUser.getFolderId(), scadaUser.getTagName(), scadaUser.getSendValue());
        } catch (RestClientException e) {
            failReason = classifyFail(e);
            failDetail = e.getMessage();
        }

        /*
         * C#은 실패도 HTTP 200 + success:false 로 준다(태그를 못 찾음, PLC 연결 실패 등).
         * 그래서 RestTemplate은 예외를 던지지 않는다 — 여기서 직접 확인해야 한다.
         *
         * C#이 주는 error는 .NET 예외 메시지 그대로라 종류를 더 가를 수 없다.
         * 그래서 전부 '쓰기 거부' 하나로 묶고, 무엇 때문인지는 화면 문구로만 알린다.
         */
        if (failReason == null && (res == null || !Boolean.TRUE.equals(res.get("success")))) {
            if (res == null) {
                failReason = FAIL_EMPTY;
                failDetail = "C#이 빈 응답을 주었습니다.";
            } else {
                failReason = FAIL_REJECT;
                failDetail = String.valueOf(res.get("error"));
            }
        }

        boolean ok = (failReason == null);

        /*
         * writeLog가 false인 경우는 momentary 버튼을 뗄 때 나가는 0이다 — 사람이 한 조작이
         * 아니라 누름의 자동 해제라서, 기록하면 버튼 한 번에 로그가 두 줄씩 쌓인다.
         * 실패해도 마찬가지로 남기지 않는다(사람이 시킨 조작이 아니다).
         */
        if (Boolean.TRUE.equals(scadaUser.getWriteLog())) {
            scadaUser.setWriteSuccess(ok);
            // 성공한 줄은 사유가 비어 있다 — write_success가 이미 성공이라고 말한다
            scadaUser.setFailReason(failReason);
            scadaUser.setAddress(ok
                    // 성공이면 주소가 C# 응답에 들어 있다(R100 등) — DB를 다시 조회할 필요가 없다
                    ? String.valueOf(res.get("address"))
                    // 실패면 응답이 없거나 주소가 빠져 있어 DB에서 찾는다
                    : findAddress(scadaUser));

            /*
             * 소수 칸(P 등)은 화면이 10을 곱한 정수를 보낸다 — PLC 레지스터가 정수만 담아서다.
             * 로그에는 작업자가 넣은 값(3.5)이 남아야 하므로 화면이 준 logValue로 바꿔 적는다.
             * PLC 쓰기는 위에서 이미 sendValue(35)로 끝났다.
             */
            if (scadaUser.getLogValue() != null && !scadaUser.getLogValue().isBlank()) {
                scadaUser.setSendValue(scadaUser.getLogValue());
            }

            /*
             * 로그를 남기다 실패해도 PLC 쓰기 결과는 그대로 화면에 알려야 한다.
             * 여기서 터지면 "PLC는 거부했는데 화면에는 DB 오류가 뜨는" 상황이 된다.
             */
            try {
                scadaDao.insertLog(scadaUser);
            } catch (RuntimeException e) {
                log.error("scada_log 기록 실패 (tag={}, success={})", scadaUser.getTagName(), ok, e);
            }
        }

        if (!ok) {
            // 화면에는 분류와 원문을 같이 보낸다 — 로그에는 분류만 남으므로 여기서만 볼 수 있다
            throw new BusinessException(ErrorCode.INTERNAL_SERVER_ERROR,
                    failDetail == null ? failReason : failReason + " — " + failDetail);
        }

        return true;
    }

    /**
     * RestTemplate이 던진 예외를 로그에 남길 분류로 바꾼다.
     *
     * <p>
     * 예외 종류만 보고 가른다 — 메시지 문구로 판단하면 스프링 버전이 올라가 문구가 바뀔 때
     * 조용히 엉뚱한 분류로 넘어간다.
     * </p>
     */
    private String classifyFail(RestClientException e) {
        // C#은 살아 있는데 4xx/5xx를 준 경우
        if (e instanceof HttpStatusCodeException) {
            return FAIL_SERVER;
        }
        if (e instanceof ResourceAccessException) {
            // 2초를 못 채운 것과 아예 못 붙은 것은 원인이 달라서 따로 본다
            if (e.getCause() instanceof SocketTimeoutException) {
                return FAIL_TIMEOUT;
            }
            // ConnectException, UnknownHostException, 그 밖의 I/O 오류
            return FAIL_CONNECT;
        }
        // 응답은 받았는데 Map으로 못 읽는 경우 등 — C# 쪽 문제로 본다
        return FAIL_SERVER;
    }

    /**
     * 쓰기가 실패했을 때 로그에 넣을 주소를 DB에서 찾는다.
     *
     * <p>
     * 여기서 또 터지면 원래 실패 사유가 묻히므로 삼켜서 null로 둔다 — 주소가 없는 로그가
     * 주소 때문에 사라진 로그보다 낫다.
     * </p>
     */
    @Override
    public String findAddress(ScadaUser scadaUser) {
        try {
            ScadaUser found = scadaDao.getTagAddress(scadaUser);
            return found == null ? null : found.getAddress();
        } catch (RuntimeException e) {
            log.warn("태그 주소 조회 실패 (folderId={}, tag={})",
                    scadaUser.getFolderId(), scadaUser.getTagName(), e);
            return null;
        }
    }

    @Override
    public List<ScadaTrend> getTrendMemoList(ScadaTrend scadaTrend) {
        return scadaDao.getTrendMemoList(scadaTrend);
    }

    @Override
    public boolean insertTrendMemo(ScadaTrend scadaTrend) {
        return scadaDao.insertTrendMemo(scadaTrend);
    }

    @Override
    public boolean updateTrendMemo(ScadaTrend scadaTrend) {
        return scadaDao.updateTrendMemo(scadaTrend);
    }

    @Override
    public boolean deleteTrendMemo(ScadaTrend scadaTrend) {
        return scadaDao.deleteTrendMemo(scadaTrend);
    }

    @Override
    public List<ScadaSetting> getSettingList(ScadaSetting scadaSetting) {
        return scadaDao.getSettingList(scadaSetting);
    }

    @Override
    public boolean updateSetting(ScadaSetting scadaSetting) {
        return scadaDao.updateSetting(scadaSetting);
    }

    @Override
    public String getSettingValue(String settingKey) {
        return scadaDao.getSettingValue(settingKey);
    }

    @Override
    public ScadaSetting getSessionLimitMin(ScadaSetting scadaSetting) {
        return scadaDao.getSessionLimitMin(scadaSetting);
    }

    @Override
    public List<ScadaTrend> getTrendRangeList(ScadaTrend scadaTrend) {
        return scadaDao.getTrendRangeList(scadaTrend);
    }

    @Override
    public boolean updateTrendRange(ScadaTrend scadaTrend) {
        return scadaDao.updateTrendRange(scadaTrend);
    }

    @Override
    public boolean updateAlarmDesc(ScadaAlarm scadaAlarm) {
        return scadaDao.updateAlarmDesc(scadaAlarm);
    }

    @Override
    public ScadaAlarm getAlarmFileInfo(String tagId) {
        // tag_id는 숫자다 — 숫자가 아니면 쿼리까지 보내지 않는다
        if (tagId == null || !tagId.matches("\\d+")) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "알람을 지정해 주세요.");
        }
        ScadaAlarm key = new ScadaAlarm();
        key.setTagId(tagId);
        ScadaAlarm info = scadaDao.getAlarmFileInfo(key);
        if (info == null) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "알람을 찾을 수 없습니다.");
        }
        return info;
    }

    /*
     * 순서가 중요하다: 새 파일을 먼저 저장 → DB를 새 이름으로 → 옛 파일 삭제.
     *   - DB를 먼저 바꾸면 저장이 실패했을 때 DB가 없는 파일을 가리킨다.
     *   - DB가 실패하면 방금 저장한 새 파일을 지운다(폴더에 주인 없는 파일이 남지 않게).
     *   - 옛 파일은 DB가 바뀐 뒤에 지운다. 그 삭제가 실패해도 화면은 이미 새 파일을 본다.
     */
    @Override
    public ScadaAlarm uploadAlarmFile(String tagId, String kind, MultipartFile file) {
        AlarmFileStorage.checkKind(kind);
        ScadaAlarm info = getAlarmFileInfo(tagId);
        boolean pdf = AlarmFileStorage.KIND_PDF.equals(kind);

        String stored = alarmFileStorage.save(kind, file);
        String original = AlarmFileStorage.cleanOriginalName(file.getOriginalFilename(),
                pdf ? "file.pdf" : stored);

        ScadaAlarm next = new ScadaAlarm();
        next.setTagId(tagId);
        boolean ok;
        try {
            if (pdf) {
                next.setPdfFile(stored);
                next.setPdfName(original);
                ok = scadaDao.updateAlarmPdf(next);
            } else {
                next.setImgFile(stored);
                next.setImgName(original);
                ok = scadaDao.updateAlarmImg(next);
            }
        } catch (RuntimeException e) {
            alarmFileStorage.deleteQuietly(stored);
            throw e;
        }
        if (!ok) {
            alarmFileStorage.deleteQuietly(stored);
            throw new BusinessException(ErrorCode.NOT_FOUND, "알람을 찾을 수 없습니다.");
        }

        alarmFileStorage.deleteQuietly(pdf ? info.getPdfFile() : info.getImgFile());
        return next;
    }

    /* DB를 먼저 비우고 그다음 파일을 지운다 — 거꾸로 하면 파일 삭제 뒤 DB가 실패했을 때
       DB가 없는 파일을 가리킨 채 남는다. */
    @Override
    public boolean deleteAlarmFile(ScadaAlarm scadaAlarm) {
        String kind = AlarmFileStorage.checkKind(scadaAlarm.getKind());
        ScadaAlarm info = getAlarmFileInfo(scadaAlarm.getTagId());
        boolean pdf = AlarmFileStorage.KIND_PDF.equals(kind);

        ScadaAlarm next = new ScadaAlarm();
        next.setTagId(info.getTagId());
        boolean ok;
        if (pdf) {
            next.setPdfFile("");
            next.setPdfName("");
            ok = scadaDao.updateAlarmPdf(next);
        } else {
            next.setImgFile("");
            next.setImgName("");
            ok = scadaDao.updateAlarmImg(next);
        }
        if (ok) {
            alarmFileStorage.deleteQuietly(pdf ? info.getPdfFile() : info.getImgFile());
        }
        return ok;
    }
}
