package com.mes.domain.scada;

import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * SCADA(HMI) 사용자 — global_dream 스키마의 {@code user} 테이블 1행.
 *
 * <p>컬럼이 id / user_id / user_password / user_name 4개뿐이라 부서·권한·사용여부 같은 항목은 아직 없다.
 * 요청 바디와 응답에도 이 클래스를 그대로 쓴다(요청 전용 클래스를 따로 두지 않는다).</p>
 */
@Data
@NoArgsConstructor
public class ScadaUser {

    private Long id;
    private String userId;
    private String userPassword;
    private String userName;
    private String logId;
    private String address;
    private String sendValue;
    /** writeTag 요청 전용 — 로그의 send_value에 sendValue 대신 남길 화면 값(소수 칸: PLC엔 ×10) */
    private String logValue;
    private String insertDate;
    private String userRole;
    private String deleteYn;
    private String authCombustion;
    private String authDrive;
    private String authAtmosphere;
    private String authAutoHeat;
    private String authAlarm;
    private String authTrend;
    private String authAlarmHist;
    private String authTemp;
    private String folderId;
    private String tagName;
    private Boolean writeLog;
    /** writeTag 요청 전용 — true면 실수 태그(ez_scada.real_folders_tags)에 쓴다. 값은 소수 그대로(12.5) */
    private Boolean realTag;
    private Boolean writeSuccess;
    private String failReason;
    private String authEngineering;
    private String authLog;
    private String authAlarmNow;
    private String description;
}
