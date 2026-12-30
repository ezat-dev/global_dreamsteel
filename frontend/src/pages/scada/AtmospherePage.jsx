import { Fragment, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import AtmosphereOverview from '../../components/scada/AtmosphereOverview';
import AtmosConditionPanel from '../../components/scada/AtmosConditionPanel';
import AtmosValvePanel from '../../components/scada/AtmosValvePanel';
import useFolderTagValues from '../../components/scada/useFolderTagValues';
import useRealTagValues from '../../components/scada/useRealTagValues';
import {
  lampClassOf, lampOf, tagState, writeTag, TAG_OFF, TAG_ON, TAG_UNKNOWN,
} from '../../api/scada/foldertagApi';
import { useHoldMs } from '../../components/scada/HoldMsContext';
import { beginPress, endPress } from '../../components/scada/pressGuard';
import {
  BEACONS, FITTING_TAGS, GEN_VALVE, ROTATE_VALVE, beaconGrayClass, beaconGreenClass,
  fittingAlarmClass, fittingOffClass, fittingOnClass,
} from '../../components/scada/atmosphereArtTags';
// 작화 도구가 뽑아준 설비 그림 스타일. 우리 CSS보다 먼저 깐다.
import './atmosphereOverview.css';
import './AtmospherePage.css';

/* ===========================================================================
   분위기제어

   설비 그림(블로워·가스 배관·컨트롤 밸브·발생기·로)은 작화 원본을 그대로 쓰고,
   그 위에 밸브 조작판과 자동모드 조건판을 얹는다.

   원본이 1801x742px 고정 크기라 화면에 맞춰 transform: scale로 줄인다. 얹는 판들도
   같이 줄어들어야 하므로 스케일 안쪽에 두고, 위치는 그림 좌표계(1801x742) 기준 px로 적는다.

   화면 글자는 사전 i18n/{ko,en}/atmosphere.json에 있다 — 설비판 device.<key>,
   배관 램프 lamp.<태그>, 자동모드 조건 cond.<태그>.
   =========================================================================== */

const STAGE_W = 1801;
const STAGE_H = 742;

/* 그림 위에 얹는 판의 자리 — 여기 숫자만 고치면 옮겨진다.

   설비 조각이 실제로 그려지는 자리(작화 CSS에서 확인한 값):
     블로워      x    1~ 260, y  18~111     가스        x    0~ 202, y 178~271
     컨트롤밸브  x  686~ 736, y 118~161     주배관      x  716~1463, y 129~150
     컨트롤모터  x  583~ 633, y   2~68 / 171~237   합류 세로관 x 695~716, y 45~235
     (2026-11-30 컨트롤 모터 자리로 세로관·컨트롤밸브·주배관 시작과 밸브 조작판을 +60 옮겼다)
     발생기      x 1535~1725, y  80~260     로(furnace) x  924~1801, y 600~742   (2026-12-28 값 네 줄로 194 → 260)
     질소발생기  x 1535~1725, y 390~504     (왼쪽 회색 관 x1300~1538, y 385~632 — 2026-12-28 묶음째 +70)
     내림 화살표 x 1144~1192 / 1273~1321, y 461~573   주황 세로관 x 1222~1243
     (2026-12-28 내림 묶음 — 주황 세로관·화살표·로내 투입 판·회색 세로관 — 을 -140 옮겼다)
   비어 있는 곳은 x 60~900 / y 280~740(왼쪽 아래)와 x 740~1130 / y 180~590(가운데)다. */
const SLOTS = {
  /* 원래 left 690 → 745(세로관 x 695~716, 2026-11-30 +60을 피함) → 645 / top 198 → 245
     (2026-12-28 사용자 요청 — 왼쪽으로 옮겨 내림 묶음을 -140 당길 자리를 냈다).
     합류 세로관·가스관 아래끝(y 235) 밑이라 x 716 왼쪽으로 들어갈 수 있다.
     왼쪽 상한은 가스 컨트롤 모터 아래 % 칸(MOTOR_PCT, x 579~637 / y 244~)이다 — 처음엔 600에
     놓았다가 세로가 남지 않는 화면(--at-gap 0)에서 그 칸을 덮어서 645로 당기고 배율을 1.1로 줄였다.
     CSS가 1.1배로 키운다(AtmospherePage.css의 .at-slot--valve) — 645 + 484 = 1129 /
     245 + 약 320 = 565. 오른쪽은 초록 화살표(down-1, x1144), 아래는 로 윗변(600)에 닿지 않는다. */
  valve: { left: 645, top: 245, width: 440 },
  /* 조건판은 height를 주면 그만큼 커지고, 남는 높이를 조건 7줄이 고르게 나눠 갖는다
     (AtmospherePage.css의 .at-cond / .at-cond-row 참고). 빼면 내용 높이만큼만 된다. */
  cond: { left: 40, top: 460, width: 420, height: 275 },
};

/* 세로가 남을 때(F11 전체화면 등) 밸브 조작판·조건판을 키워 빈 곳을 채운다 — 2026-12-28 사용자 요청
   ("현장에서 전체화면으로 보니 너무 비어 보인다"). 남는 세로(gap)만큼 아래 묶음이 내려가므로
   그 사이가 비는데, 거기를 두 판이 나눠 갖는다. 세로가 남지 않으면 지금 크기 그대로다.

   밸브 조작판(왼쪽 위 기준으로 커진다):
     - 가로 상한은 주황 세로관(x1222) — 화살표(x1144~)보다 오른쪽으로 나가면 판 아래끝이
       화살표 윗끝(461 + gap) 위에 있어야 하므로, 배율은 그 높이에 맞춰 정한다.
     - 기본 1.1배(세로가 안 남을 때의 자리), 최대 1.28배(645 + 440×1.28 = 1208, 세로관 앞).
     - 1.1배일 때는 예전처럼 남는 세로의 절반만큼 내리고, 그보다 크면 위끝(245)은 두고
       화살표 윗끝까지의 남는 높이 안에서 가운데에 둔다.
   조건판(왼쪽 아래 기준으로 위로 커진다): 오른끝이 밸브 조작판(645)에 닿기 전 1.4배까지
     (40 + 420×1.4 = 628). 남는 세로 30px마다 0.1배씩 커진다(16:9 전체화면이면 거의 끝까지). */
const VALVE_SCALE_BASE = 1.1;
const VALVE_SCALE_MAX = 1.28;
const ARROW_X = 1144 - 6;       // down-1 왼끝 앞
const ARROW_TOP = 461 - 8;      // down-1 윗끝 위(gap만큼 같이 내려간다)
const COND_SCALE_MAX = 1.4;

/** 남는 세로(gap)와 밸브 조작판의 원래 높이(h, 배율 전)로 배율·내림 거리를 정한다 */
function valveFit(gap, h) {
  const { left, top, width } = SLOTS.valve;
  const fit = (ARROW_TOP + gap - top) / h;          // 화살표 윗끝까지 꽉 차는 배율
  const s = Math.max(VALVE_SCALE_BASE, Math.min(VALVE_SCALE_MAX, fit));
  if (s <= VALVE_SCALE_BASE || left + width * s <= ARROW_X) {
    return { scale: VALVE_SCALE_BASE, shift: gap / 2 };
  }
  return { scale: s, shift: Math.max(0, (ARROW_TOP + gap - top - h * s) / 2) };
}

const condFit = (gap) => Math.min(COND_SCALE_MAX, 1 + gap / 300);

/* 설비 위에 얹는 제목판과 OPEN/CLOSE 칸.
   plate는 제목 띠, state는 그 아래 OPEN/CLOSE 두 글자가 놓이는 자리다.
   tone은 사진의 색 — 블로워는 회색, 가스는 주황, 발생기는 남보라.

   onCmd/offCmd가 있으면 두 칸이 조작 버튼이 되고, 램프는 명령 이름 + '_lamp'를 읽는다.
   없으면 표시 전용 램프로 남는다 — 태그가 준비된 설비만 하나씩 살릴 수 있게 갈라 두었다.
   두 태그는 한 쌍으로 움직인다: OPEN을 누르면 open=1 / close=0 이 같이 나간다.

   태그 이름의 add_는 ADDITION(첨가)이다. 이 화면엔 GAS OPEN/CLOSE가 두 벌
   있어서(왼쪽 위 ADDITION GAS, 오른쪽 발생기) 그냥 gas_로 두면 구분이 안 된다.
   작화에 BLOWE로 적혀 있지만 조건 문구가 ADDITION AIR BLOWER라서 태그는 air로 간다. */
const DEVICE_PANELS = [
  {
    key: 'blower', tone: 'blower',   // ADDITION BLOWER
    plate: { left: 4, top: 8, width: 220 },
    /* OPEN/CLOSE는 솔밸브(blowe-sol, 가운데 x 495) 바로 아래 — 2026-11-18 사용자 지정.
       예전엔 제목판 아래(left 16)였고, 이 자리에 있던 SOL 열림/닫힘 램프는 뺐다. */
    /* 폭 170 → 150(2026-12-02 사용자 허락) — 오른쪽 컨트롤 모터 아래 % 칸(MOTOR_PCT, x608 가운데)
       자리를 내느라 줄였다. 가운데 495는 그대로라 오른끝이 580 → 570. 버튼 폭은 CSS의 .at-dev--blower */
    state: { left: 495 - 75, top: 82, width: 150 },
    /* 상자 안 ON/OFF — 오른쪽 모터(블로워)용, 2026-11-18 사용자 지정. 동작은 OPEN/CLOSE와 같다.
       자리는 예전 OPEN/CLOSE가 있던 곳이다(상자 x1~260 / y18~111, 모터 그림 왼쪽). */
    boxState: { left: 16, top: 70, width: 170 },
    boxOnCmd: 'add_air_blower_on_cmd',    // M312 / 램프 M612 — 1이면 초록
    boxOffCmd: 'add_air_blower_off_cmd',  // M313 / 램프 M613 — 1이면 빨강
    onCmd: 'add_air_open_cmd',    // M324 / 램프 M624 — 1이면 초록
    offCmd: 'add_air_close_cmd',  // M325 / 램프 M625 — 1이면 빨강
    /* 2026-12-01 사용자 지정 — 블로워의 두 쌍(ON/OFF, OPEN/CLOSE)은 모멘터리다.
       누름 시간을 채우면 누른 태그에만 1, 떼면 그 태그에 0. 반대쪽 태그는 건드리지 않는다.
       아래 GAS OPEN/CLOSE와 질소발생기 OPEN/CLOSE(12/02 사용자 지정)도 같다. */
    momentary: true,
  },
  {
    key: 'gas', tone: 'gas',   // ADDITION GAS
    plate: { left: 4, top: 168, width: 178 },
    // OPEN/CLOSE는 솔밸브(gas-sol, 가운데 x 407) 바로 아래 — 위 블로워와 같은 사정
    // 폭은 위 블로워와 같이 150 — 자리는 남지만 위아래 버튼 모양을 맞춘다
    state: { left: 407 - 75, top: 244, width: 150 },
    onCmd: 'add_gas_open_cmd',    // M322 / 램프 M622 — 1이면 초록
    offCmd: 'add_gas_close_cmd',  // M323 / 램프 M623 — 1이면 빨강
    momentary: true,   // 2026-12-01 사용자 지정 — 위 블로워와 같이 모멘터리
  },
  {
    /* 발생기 — 이름판만 있다. OPEN/CLOSE 표시 램프(generator_open_lamp / generator_close_lamp)는
       2026-12-07 사용자 요청으로 뺐다(DB 행도 삭제). state가 없으면 그 칸을 그리지 않는다. */
    key: 'gen', tone: 'gen',   // 발 생 기
    /* x는 2026-11-26 상자와 같이 +45 옮긴 값이다(원래 1500 / 1495, atmosphereOverview.css 질소발생기 주석) */
    plate: { left: 1545, top: 100, width: 172 },
  },
  {
    /* 질소발생기 — 2026-11-18 사용자 요청. 위 발생기를 그대로 240px 내린 자리다
       (그림은 atmosphereOverview.css의 obj-5 등).
       모양(tone)은 위 발생기와 같고 이름판 글씨만 다르다(atmosphere.json의 device.n2gen).
       위 발생기와 달리 명령 태그가 있어서 OPEN/CLOSE가 ADDITION 블로워·가스와 같은 누름 버튼이다. */
    key: 'gen2', tone: 'gen', label: 'n2gen',   // 질소발생기
    /* 글자 간격만 4px(.at-plate--gen) → 2px — 영어 'N2 GENERATOR'가 4px이면 판(172)을 꽉 채워
       좌우 여백이 없어진다(2026-11-18 캡처로 확인). 판 폭은 상자(190) 때문에 못 늘린다. */
    /* 2026-12-28 위 RX가스 발생기 상자가 커져서(값 네 줄) 240 → 310 내렸다 */
    plate: { left: 1545, top: 100 + 310, width: 172, letterSpacing: 2 },
    state: { left: 1540, top: 158 + 310, width: 182 },
    onCmd: 'n2_gen_open_cmd',    // M328 / 램프 M628 — 1이면 초록
    offCmd: 'n2_gen_close_cmd',  // M329 / 램프 M629 — 1이면 빨강
    momentary: true,   // 2026-12-02 사용자 지정 — 래치였던 것을 위 블로워·가스와 같이 모멘터리로
  },
];

/* 압력계·솔밸브 아래에 붙는 상태 글씨. cx는 그 부품이 그려지는 가운데 x다.
     blowe-pre x 327~406 → 366    blowe-sol x 455~532 → 494
     gas-pre   x 227~305 → 266    gas-sol   x 373~441 → 407
   두 그림은 원본 작화와 맞바꿔 그렸다(atmosphereOverview.css의 .blowe-pre 주석) —
   가운데를 그대로 두었으므로 이 값은 그때 바꾸지 않았다. */
/* 넷 다 켜지고 꺼지는 램프가 아니라 늘 빨강 아니면 초록이고, 글씨도 값에 따라 바뀐다.
   초록이 되는 값은 greenWhen이다(없으면 1). 압력 램프 둘은 2026-12-07 사용자 지정으로 뒤집었다:
     0 → 초록  압력 정상
     1 → 빨강  압력 이상
   (그 전에는 연소화면 배관 램프처럼 1이 초록이었다 — 11/03.)
   값을 못 읽으면 점선(모름)에 '압력' / 'SOL'만 쓴다. 글씨는 atmosphere.json의 pipe.<kind>.
   그림 속 압력 스위치(atmosphereArtTags의 blowe-pre / gas-pre)도 같은 날 같이 뒤집었다.

   SOL 열림/닫힘 둘(add_blowe_sol_close_lamp, add_gas_sol_close_lamp)은 2026-11-18 사용자
   지정으로 뺐다 — 그 자리(솔밸브 아래)에 ADDITION BLOWER·GAS의 OPEN/CLOSE가 들어갔다. */
const PIPE_LABELS = [
  { key: 'bPre', cx: 368, top: 82, tag: 'add_blowe_pressure_abnormal_lamp', kind: 'press', greenWhen: TAG_OFF },
  { key: 'gPre', cx: 266, top: 244, tag: 'add_gas_pressure_abnormal_lamp', kind: 'press', greenWhen: TAG_OFF },
];

/* 컨트롤 모터 두 대(blowe-motor / gas-motor) 아래의 % 표시칸 — 2026-12-02 사용자 요청. 표시 전용.
     모터 그림 x 583~633 → 가운데 608. top은 같은 줄의 OPEN/CLOSE(82 / 244)와 맞췄다
     (모터 아래끝 68.4 / 237.4 바로 밑).
   태그는 모터마다 따로 둔다. 처음엔 임시 M300이었고(sql/atmos_control_motor_pct_tags_261202.sql)
   2026-12-07 사용자가 실주소를 주었다 — DB address만 바꿨다. */
const MOTOR_PCT = [
  { key: 'air', cx: 608, top: 82, tag: 'add_air_control_motor_pct' },   // R809
  { key: 'gas', cx: 608, top: 244, tag: 'add_gas_control_motor_pct' },  // R801
];

/* RX가스 발생기 상자 안 값 네 줄 — 2026-12-28 사용자 요청(엑셀: CO D880 / CO2 D882 / 상부 온도 D884 /
   하부 온도 D886). 표시 전용. 상자(obj-3)를 y 80~260으로 키우고 이름판(y 100~) 아래에 줄을 놓는다.
   글자는 atmosphere.json의 genVal.<key>, 단위는 unit.

   값은 실수다(2026-12-30) — folders_tags(정수)가 아니라 real_folders_tags 폴더 15의 태그 DF880~DF886을
   읽는다(이름 = 사용자가 DB에 넣은 그대로). C#이 워드 두 개를 실수로 바꿔 준다.
   소수 자리(decimals)는 CO·CO2 2자리, 온도 1자리(2026-12-30 사용자 지정) — 모자라면 0을 채우고
   넘치면 반올림한다(10 → 10.00 / 10.0).
   예전 정수 태그(rx_gen_co_pv 등, 폴더 10)는 더 이상 화면에서 쓰지 않는다. */
const GEN_VALUES_BOX = { left: 1545, top: 136, width: 172 };
const GEN_REAL_FOLDER_ID = 15;
const GEN_VALUES = [
  { key: 'co', tag: 'DF880', unit: '%', decimals: 2 },
  { key: 'co2', tag: 'DF882', unit: '%', decimals: 2 },
  { key: 'topTemp', tag: 'DF884', unit: '℃', decimals: 1 },
  { key: 'bottomTemp', tag: 'DF886', unit: '℃', decimals: 1 },
];

/* 로(obj-4, y 600~742)로 내려가는 관 끝에 붙는 이름판.
   사진처럼 초록 화살표 두 개의 정중앙에 오게 한다 —
     down-1 x 1144~1192 → 중심 1168,  down-2 x 1273~1321 → 중심 1297
     둘의 가운데 = 1232 이므로 left = 1232 - 폭/2.
   (2026-12-28 내림 묶음째 -140 옮겼다 — 원래 화살표 1284 / 1413, 판 left 1277)
   세로는 화살표 아래끝(573)과 로 윗변(600) 사이에 걸치도록 잡았다. */
const FURNACE_PLATE = { left: 1137, top: 592, width: 190 };   // 로내 투입 (atmosphere.json의 furnace)

/* 로 위에 얹는 O2 센서 표시부 — PLC가 주는 값이라 표시 전용이다.
     o2_pv    R805   (예전 D241)
   11/18에 아래 줄(o2_pv_2, R806, 청록)을 더했다가 2026-11-26 사용자 요청으로 뺐다 — 센서는 하나다.
   줄을 다시 늘리려면 여기 한 줄 더 넣고 tone별 색(AtmospherePage.css의 .at-o2--<tone>)을 만든다.
   세로는 로(y600~742) 안 620.
   가로는 원래 940(로 왼쪽 끝)이었는데, 2026-12-28 로내 투입 판이 x1137~1327로 당겨지며 겹쳐서
   판 오른쪽(회색 관 아래끝 x1345 너머)으로 옮겼다. 좁은 화면 1.12배로 커져도 로 오른끝(1801) 안이다. */
const O2_PANEL = { left: 1400, titleWidth: 135, valueWidth: 100 };
const O2_ROWS = [
  { key: 'o2', top: 620, tag: 'o2_pv', tone: 'blue' },
];

/* 이 화면의 PLC 태그가 든 폴더 — ez_scada.folders.id (폴더 이름 '분위기제어').
   DB에 만든 행의 id와 반드시 같아야 한다. 틀리면 오류가 아니라 태그 0개 응답으로
   조용히 실패하니, 값이 '---'로 나오면 여기를 먼저 본다. */
const AT_FOLDER_ID = 10;

/* ADDITION CONTROL MOTOR VALVE 자동/수동 모드 — 2026-12-07 사용자 지정.
   예전엔 자동모드·수동모드 두 칸(add_valve_auto_cmd / add_valve_manual_cmd)이었는데
   토글 버튼 하나로 합쳤다.
     add_valve_mode_cmd       M337  누름 시간을 채우면 지금 값의 반대(0→1, 1→0)를 쓴다
     add_valve_mode_cmd_lamp  M637  1 → 수동모드(빨강), 0 → 자동모드(초록)
   램프 이름은 lampOf 규칙(명령 + '_lamp')을 따른다. */
const VALVE_MODE_CMD = 'add_valve_mode_cmd';

/* 자동모드 전환 조건 — 순서와 문구는 현장 HMI 화면 그대로.

   일곱 줄 다 늘 초록 아니면 빨강이다(켜지고 꺼지는 램프가 아니다).
   greenWhen이 초록이 되는 값이고 나머지 값이 빨강, 못 읽으면 점선이다.

   대부분 1에서 초록인데 GAS PRESSURE 정상과 발생기 GAS OPEN 둘만 0에서 초록이다.
   바로 위 AIR PRESSURE 정상은 1에서 초록이라 나란히 놓고 보면 거꾸로처럼 보이는데,
   PLC가 그렇게 준다. 램프가 반대로 보이면 여기 greenWhen부터 확인할 것. */
const CONDITIONS = [
  { key: 'blower', tag: 'add_air_blower_on_lamp', greenWhen: TAG_ON },          // ADDITION AIR BLOWER ON
  { key: 'airSol', tag: 'add_air_sol_valve_lamp', greenWhen: TAG_ON },          // ADDITION AIR SOL VALVE ON
  { key: 'airPress', tag: 'add_air_pressure_normal_lamp', greenWhen: TAG_ON },  // ADDITION AIR PRESSURE 정상
  { key: 'gasSol', tag: 'add_gas_sol_valve_on_lamp', greenWhen: TAG_ON },       // ADDITION GAS SOL VALVE ON
  { key: 'gasPress', tag: 'add_gas_pressure_normal_lamp', greenWhen: TAG_OFF }, // ADDITION GAS PRESSURE 정상
  { key: 'refTemp', tag: 'allow_temp_reach_lamp', greenWhen: TAG_ON },          // 허용 기준온도 도달
  { key: 'genGas', tag: 'generator_gas_open_lamp', greenWhen: TAG_OFF },        // 발생기 GAS OPEN
];

export default function AtmospherePage() {
  const { t, i18n } = useTranslation('atmosphere');
  const stageRef = useRef(null);
  const [scale, setScale] = useState(0);
  /* 그림 아래 남는 세로(그림 좌표 px). 그림은 비율이 고정이라 창이 세로로 넉넉하면
     (F11 전체화면, 설명서를 연 동안) 아래가 빈다 — 그 높이만큼 아래 묶음(로·화살표·조건판·O2)을
     내리고 내림관을 늘려서 채운다(AtmospherePage.css의 --at-gap). 그림을 늘리지는 않는다.
     세로가 모자라 세로 기준으로 줄어든 창에서는 0이다. */
  const [gap, setGap] = useState(0);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;

    /* 설명서를 열고 닫거나 F11로 창 세로가 바뀌면 여기가 다시 불린다. */
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      const s = Math.min(width / STAGE_W, height / STAGE_H);
      setScale(s);
      setGap(Math.max(0, Math.floor(height / s - STAGE_H)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* 밸브 조작판의 배율 전 높이 — 배율 계산(valveFit)에 쓴다. transform은 offsetHeight에 들지 않아
     배율과 무관한 원래 높이가 나온다. 글자 크기가 언어마다 달라 언어가 바뀌면 다시 잰다. */
  const valveRef = useRef(null);
  const [valveH, setValveH] = useState(255);
  useEffect(() => {
    const h = valveRef.current?.offsetHeight;
    if (h) setValveH(h);
  }, [scale, i18n.language]);
  const valveLayout = valveFit(gap, valveH);

  /* 이 화면의 PLC 값 — 램프·밸브 패널·조건판이 전부 여기서 온다.
     작화 위 그림 중 로내 투입 화살표(down-1 / down-2)는 태그가 없다 —
     맞는 PLC 값이 없어서 그냥 그려만 둔다. */
  /* OPEN/CLOSE를 누른 뒤에도 PLC를 따로 바로 읽지 않는다 — 바뀐 램프는 0.9초 폴링으로만
     들어온다(10/30 사용자 결정, foldertagApi의 PLC_POLL_MS). */
  const { values: tagValues, error: tagValueError } = useFolderTagValues(AT_FOLDER_ID);
  // RX가스 발생기 값 네 줄 — 실수 태그(real_folders_tags, 폴더 15)
  const genRealValues = useRealTagValues(GEN_REAL_FOLDER_ID);
  /** 실수 값 — 못 읽었으면 '---', 읽었으면 그 줄의 소수 자리(GEN_VALUES의 decimals) */
  const genText = (g) => {
    const v = genRealValues?.[g.tag];
    const n = v == null || v === '' ? NaN : Number(v);
    return Number.isFinite(n) ? n.toFixed(g.decimals) : '---';
  };

  /** 압력계·솔밸브 아래 램프 — 이름 자체가 상태값이라(_cmd가 없다) 값을 바로 읽는다.
      늘 초록 아니면 빨강이고, 못 읽을 때만 점선이다. */
  /** 배관 상태 램프 — greenWhen(기본 1)이면 초록·on 글씨, 반대 값이면 빨강·off 글씨,
      못 읽으면 점선·unknown 글씨 */
  const pipeState = (l) => {
    const st = tagState(tagValues?.[l.tag]);
    if (st === TAG_UNKNOWN) return { cls: ' is-unknown', text: t(`pipe.${l.kind}.unknown`) };
    return st === (l.greenWhen ?? TAG_ON)
      ? { cls: ' is-on', text: t(`pipe.${l.kind}.on`) }
      : { cls: ' is-alarm', text: t(`pipe.${l.kind}.off`) };
  };

  /* 배관 부속(왼쪽 위 다섯 + 질소발생기 압력 스위치·솔밸브) — 값이 1이면 초록, 0이거나 못 읽으면 회색.
     구동화면 화살표·모터와 같은 방식이다: 작화는 memo로 묶인 고정 그림이라 값을 넘기지
     않고, 무대에 클래스만 붙여서 실제로 색을 바꾸는 일은 AtmospherePage.css가 맡는다.

     켜짐·꺼짐 둘 다 클래스를 붙인다 — 둘 다 filter가 필요해서다(꺼짐은 회색으로 만들고
     켜짐은 초록으로 물들인다). 한쪽만 붙이면 0일 때 가스 밸브의 주황이 그대로 남는다.

     tagValues 아래에 두어야 한다 — 위에 두면 선언 전에 읽어서(TDZ) 렌더가 통째로 죽는다. */
  /* 질소발생기 압력 스위치·솔밸브(zeroRed)는 0일 때 빨강, 못 읽으면 회색.
     왼쪽 위 압력·솔 넷과 블로워(offRed)는 0이거나 못 읽으면 빨강(연소화면과 같은 규칙). */
  /* 초록이 되는 값은 greenWhen(없으면 1). 압력 스위치 셋은 0이 초록이다(2026-12-07 사용자 지정) —
     그때 zeroRed·offRed의 '0'은 '초록이 아닌 값'(1)으로 읽는다. */
  const fittingClasses = Object.entries(FITTING_TAGS)
    .map(([cls, fitting]) => {
      const st = tagState(tagValues?.[fitting.tag]);
      if (st === (fitting.greenWhen ?? TAG_ON)) return ` ${fittingOnClass(cls)}`;
      if (fitting.offRed || (st !== TAG_UNKNOWN && fitting.zeroRed)) return ` ${fittingAlarmClass(cls)}`;
      return ` ${fittingOffClass(cls)}`;
    })
    .join('')
    /* 발생기 볼밸브 — 1일 때만 초록. 0이거나 못 읽으면 클래스 없이 그림 원래 색이다
       (위 부속들과 달리 회색으로 죽이지 않는다 — 2026-11-24 사용자 지정). */
    + (tagState(tagValues?.[GEN_VALVE.tag]) === TAG_ON ? ` ${fittingOnClass(GEN_VALVE.cls)}` : '');

  /* 값을 못 받았으면 0이 아니라 '---'로 보여준다 — 읽지 못한 값을 0으로 그리면
     실제로 0인 것과 구분되지 않는다. */
  const o2Text = (tag) => {
    const v = tagValues?.[tag];
    return v == null || v === '' ? '---' : String(v);
  };

  /* 자동모드 동작 조건 일곱 줄 — 줄마다 초록이 되는 값이 다르다(greenWhen). */
  const conditions = CONDITIONS.map((c) => {
    const st = tagState(tagValues?.[c.tag]);
    const lamp = st === TAG_UNKNOWN ? ' unknown' : (st === c.greenWhen ? ' on' : ' alarm');
    return { ...c, lamp };
  });

  /* 발생기 위 경광등 — 0이면 초록(정상), 1이면 그림 그대로 빨강, 못 읽으면 회색.
     밸브·모터와 달리 1일 때 아무것도 안 건다 — 원래 빨간 경광등이라 그게 맞다. */
  /* 주배관 위 컨트롤 밸브 — 1일 때만 돈다. 0이거나 못 읽으면 선다(롤러·팬과 같은 규칙).
     색은 안 건드린다. 여기만 클래스가 아니라 작화에 boolean을 넘기는데, 회전이 SVG 안의
     <animateTransform>이라 바깥 CSS로는 멈출 수 없어 그림 파일을 바꿔 끼우기 때문이다. */
  const valveSpinning = tagState(tagValues?.[ROTATE_VALVE.tag]) === TAG_ON;

  /* 경광등 둘(발생기·질소발생기) — 각자 자기 태그를 본다. */
  const beaconClass = BEACONS.map((b) => {
    const st = tagState(tagValues?.[b.tag]);
    if (st === TAG_OFF) return ` ${beaconGreenClass(b.cls)}`;
    return st === TAG_UNKNOWN ? ` ${beaconGrayClass(b.cls)}` : '';
  }).join('');

  /* ── ADDITION 블로워·가스 OPEN/CLOSE ───────────────────────────────────
     세 방식이 있다.
     · 래치(지금은 쓰는 버튼 없음 — 밸브 자동/수동이 쓰다가 12/07 토글로 바뀜): holdMs를 채우면
       누른 쪽 태그에 1, 반대쪽 태그에 0을 주고 그대로 남는다. 떼는 것은 아무 값도 보내지 않는다.
     · 토글(밸브 자동/수동, handleTogglePress): holdMs를 채우면 지금 값의 반대를 보내고 그대로 남는다.
     · 모멘터리(블로워 ON/OFF·OPEN/CLOSE, 가스 OPEN/CLOSE — 12/01, 질소발생기 OPEN/CLOSE — 12/02
       사용자 지정): holdMs를 채우면 누른
       태그에만 1, 떼면 그 태그에 0. 반대쪽 태그는 건드리지 않는다 — 연소화면 버튼과 같다. */

  const [writeError, setWriteError] = useState('');

  /* 조작 버튼을 이만큼 누르고 있어야 실제로 명령이 나간다(다른 화면과 같은 값 —
     엔지니어링 화면의 누름 시간, 기본 2초). 설비 명령이라 스치듯 눌린 것으로 밸브가
     움직이면 안 된다 — 채우는 동안 버튼에 진행 바가 차고, 그 전에 떼면 아무것도 보내지 않는다.
     CSS 애니메이션 길이도 이 값을 inline style로 받아 간다(두 곳에 적으면 어긋난다). */
  const holdMs = useHoldMs();

  // 지금 누르고 있는 태그 — 진행 바를 그리는 데만 쓴다(버튼을 비활성화하지 않는다)
  const [heldTag, setHeldTag] = useState('');
  // 누름 시간을 채워서 실제로 값이 나간 태그 — 테두리(.is-armed)를 그리는 데 쓴다
  const [armedTag, setArmedTag] = useState('');

  /* 누름 상태를 ref로도 들고 있는다. window 이벤트 핸들러가 state를 보면 첫 렌더의
     값에 갇혀서 타이머를 못 지운다. */
  const heldRef = useRef(null);
  const holdTimerRef = useRef(null);
  /* 모멘터리 누름에서 1이 이미 나갔는지 — 떼는 0을 보낼지 가른다(래치 누름은 늘 false).
     1과 0의 순서는 chainRef로 지킨다 — 따로 보내면 0이 먼저 도착해 비트가 1로 남을 수 있다. */
  const momentaryArmedRef = useRef(false);
  const chainRef = useRef(Promise.resolve());

  /* 누름 시간을 채웠을 때 실제로 나가는 쓰기.
     반대쪽을 먼저 0으로 내리고 그 다음 누른 쪽을 1로 올린다. 순서가 중요하다 —
     1을 먼저 보내면 그 사이 OPEN과 CLOSE가 같이 1인 순간이 생기고, PLC가 그 순간을
     읽으면 열라는 명령과 닫으라는 명령을 동시에 받는다.

     0도 로그를 남긴다. 모멘터리 버튼의 0은 누름이 끝나서 자동으로 내려가는 것이라
     기록하지 않지만, 여기 0은 사람이 누른 결과로 PLC에 실제로 쓴 값이다.
     scada_log는 태그 값이 언제 무엇으로 바뀌었는지를 보는 곳이라 빠지면 안 된다. */
  const sendPair = (selfCmd, otherCmd) => writeTag(AT_FOLDER_ID, otherCmd, 0)
    .then(() => writeTag(AT_FOLDER_ID, selfCmd, 1))
    .catch((e) => setWriteError(`${selfCmd} — ${e.message}`));

  /* pressId는 진행 바·테두리를 그릴 버튼을 가린다(기본은 태그 이름).
     momentary면 반대쪽(otherCmd)은 쓰지 않고 누른 태그만 1 → 떼면 0이다. */
  const handlePress = (selfCmd, otherCmd, pressId = selfCmd, momentary = false) => {
    if (heldRef.current) return;   // OPEN과 CLOSE를 동시에 누르는 상황은 만들지 않는다
    heldRef.current = selfCmd;
    momentaryArmedRef.current = false;
    setHeldTag(pressId);
    setArmedTag('');
    setWriteError('');

    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null;
      setArmedTag(pressId);
      if (!momentary) {
        sendPair(selfCmd, otherCmd);
        return;
      }
      momentaryArmedRef.current = true;
      // 지금부터 이 버튼의 0이 나가야 한다 — 그 전에는 로그인 화면으로 넘어가지 않는다(pressGuard)
      beginPress();
      chainRef.current = writeTag(AT_FOLDER_ID, selfCmd, 1)
        .catch((e) => setWriteError(`${selfCmd} — ${e.message}`));
    }, holdMs);
  };

  /* 토글 누름 — 밸브 자동/수동 모드 버튼(VALVE_MODE_CMD, 2026-12-07 사용자 지정).
     holdMs를 채우면 그 태그의 지금 값의 반대(0이면 1, 1이면 0)를 보내고 그대로 남는다.
     떼는 것은 아무 값도 보내지 않는다(handleRelease가 타이머만 거둔다 — momentaryArmedRef가 false).

     보낼 값은 누르는 순간의 값으로 정한다 — 타이머 안에서 다시 읽으면 손이 떠난 뒤
     폴링으로 바뀐 값을 뒤집게 된다(구동화면 설비 OFF 버튼과 같은 처리).
     지금 값을 못 읽으면 무엇을 보낼지 정할 수 없으므로 누름 자체를 시작하지 않는다. */
  const handleTogglePress = (tag) => {
    if (heldRef.current) return;
    const st = tagState(tagValues?.[tag]);
    if (st === TAG_UNKNOWN) return;
    const next = st === TAG_ON ? 0 : 1;

    heldRef.current = tag;
    momentaryArmedRef.current = false;
    setHeldTag(tag);
    setArmedTag('');
    setWriteError('');

    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null;
      setArmedTag(tag);
      writeTag(AT_FOLDER_ID, tag, next)
        .catch((e) => setWriteError(`${tag} — ${e.message}`));
    }, holdMs);
  };

  /* 시간을 채우기 전에 떼면 예약된 쓰기를 취소하는 것이 전부다.
     래치는 채운 뒤에 떼도 할 일이 없고, 모멘터리는 채운 뒤에 떼면 그 태그에 0을 보낸다. */
  const handleRelease = () => {
    const name = heldRef.current;
    if (!name) return;
    heldRef.current = null;
    setHeldTag('');
    setArmedTag('');

    clearTimeout(holdTimerRef.current);
    holdTimerRef.current = null;

    if (!momentaryArmedRef.current) return;
    momentaryArmedRef.current = false;

    /* 1이 실패했어도 0은 보낸다 — 확실히 내리는 쪽이 안전하다.
       log=false: 이 0은 누름의 자동 해제라 기록하지 않는다(연소화면과 같다). */
    chainRef.current = chainRef.current
      .then(() => writeTag(AT_FOLDER_ID, name, 0, false))
      .catch((e) => setWriteError(t('common:hmi.releaseFailed', { name, msg: e.message })))
      .finally(endPress);
  };

  /* 뗌을 버튼이 아니라 window에서 받는다.
     손가락이 버튼 밖으로 나가서 떼도, 창이 포커스를 잃어도(탭 전환·알림창) 진행 바가
     계속 차 있다가 명령이 나가 버리면 안 된다. 버튼의 onPointerUp만 믿으면 그런
     경우에 취소가 안 된다.
     핸들러가 ref와 setState만 건드려서 렌더마다 새로 걸 필요가 없다. */
  useEffect(() => {
    const release = () => handleRelease();
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', release);

    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      window.removeEventListener('blur', release);
      release();   // 화면을 떠날 때 예약된 쓰기가 있으면 취소한다
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* 명령 버튼 한 쌍 — onText 쪽이 onCmd, offText 쪽이 offCmd다.
     솔밸브 아래 OPEN/CLOSE와 블로워 상자 안 ON/OFF가 이것을 같이 쓴다(태그와 글자만 다르다). */
  const cmdButtons = (onCmd, offCmd, onText, offText, momentary = false) => (
    /* other = 반대쪽 버튼의 태그. 래치면 누를 때 이쪽에 1, 반대쪽에 0을 준다.
       momentary면 other는 쓰지 않는다(이쪽만 1 → 떼면 0). */
    [
      { cmd: onCmd, other: offCmd, text: onText, onClassName: ' is-on' },
      /* 끄는 쪽 — 램프가 1일 때 빨강, 0이면 회색. 예전엔 0일 때 빨강이었는데(연소화면 MAIN GAS
         CLOSE와 같은 규칙) 2026-12-07 사용자 지정으로 켜는 쪽처럼 1에서 켜지게 바꿨다.
         블로워 ON/OFF·OPEN/CLOSE, 가스 OPEN/CLOSE, 질소발생기 OPEN/CLOSE 여덟 버튼이 이 줄을 같이 쓴다. */
      { cmd: offCmd, other: onCmd, text: offText, onClassName: ' is-alarm' },
    ].map((b) => {
      const pressId = `${b.cmd}:${b.text}`;
      return (
        /* disabled를 걸지 않는다 — 비활성 요소는 뗌 이벤트를 못 받아서
           시간을 채우기 전에 떼도 취소가 안 된다. */
        <button
          type="button"
          key={b.cmd}
          /* 켜는 쪽·끄는 쪽 둘 다 lampClassOf의 기본값(TAG_ON) — 램프가 1일 때 켜진다. */
          className={`hmi-lampbox${lampClassOf(tagValues, b.cmd, b.onClassName, b.litWhen)}`
            + (heldTag === pressId ? ' is-held' : '')
            + (armedTag === pressId ? ' is-armed' : '')}
          onPointerDown={() => handlePress(b.cmd, b.other, pressId, momentary)}
          data-tag={b.cmd}
          title={t(momentary ? 'momentaryTip' : 'openCloseTip', {
            sec: holdMs / 1000, other: b.other, cmd: b.cmd, lamp: lampOf(b.cmd),
          })}
        >
          {b.text}
          {heldTag === pressId && (
            <span
              className="at-hold-bar"
              style={{ animationDuration: `${holdMs}ms` }}
            />
          )}
        </button>
      );
    })
  );

  /* ADDITION CONTROL MOTOR VALVE — 자동/수동 모드 버튼만 명령 태그(VALVE_MODE_CMD)이고
     나머지는 여기 있는 값 태그다. 쓰는 칸도 읽는 태그와 같은 이름을 쓴다
     (온도제어의 SV처럼 표시용·입력용이 갈리지 않는다). */
  const VALVE_TAGS = {
    pv: 'add_control_motor_valve_pv',
    sv: 'add_control_motor_valve_sv',
    mv: 'add_control_motor_valve_mv',
    p: 'add_control_motor_valve_p',
    i: 'add_control_motor_valve_i',
    d: 'add_control_motor_valve_d',
    refTemp: 'add_control_motor_allow_temp',
    manualMv: 'add_control_motor_valve_manual_mv',
  };
  const VALVE_LAMP = 'add_control_motor_allow_temp_lamp';

  /* 소수를 받는 칸과 자릿수(온도제어 TempZonePanel의 DECIMALS와 같은 규칙).
     PLC 레지스터가 정수만 담아서 10^자릿수를 곱한 정수로 쓰고, 읽은 값은 나눠 보여준다
     — P 12.5 → PLC 125. 숫자패드 자릿수·범위는 AtmosValvePanel에 있다. */
  const VALVE_DECIMALS = { p: 1 };

  /* 값을 못 받았으면 0이 아니라 '---'다 — 읽지 못한 설정값을 0으로 그리면
     실제로 0인 것과 구분되지 않는다. */
  const valveText = (field) => {
    const v = tagValues?.[VALVE_TAGS[field]];
    if (v == null || v === '') return '---';
    const d = VALVE_DECIMALS[field] ?? 0;
    const n = Number(v);
    return d > 0 && Number.isFinite(n) ? (n / 10 ** d).toFixed(d) : String(v);
  };

  const refTempState = tagState(tagValues?.[VALVE_LAMP]);
  const valve = {
    pv: valveText('pv'),
    sv: valveText('sv'),
    mv: valveText('mv'),
    p: valveText('p'),
    i: valveText('i'),
    d: valveText('d'),
    refTemp: valveText('refTemp'),
    manualMv: valveText('manualMv'),
    /* 도달 램프는 세 갈래다 — 도달(초록) / 아직(꺼짐) / 못 읽음(점선).
       못 읽은 것을 '아직'으로 그리면 도달했는데 안 한 것으로 보게 된다. */
    refTempLamp: refTempState === TAG_UNKNOWN ? ' unknown' : (refTempState === TAG_ON ? ' on' : ''),
  };

  const handleValveChange = (field, value) => {
    /* 숫자패드가 문자열을 준다. C#은 PLC 워드를 정수로만 읽고 쓰므로 정수로 맞춘다 —
       온도·연소·구동·쿨링 화면의 같은 자리와 맞춘 처리다. 숫자패드가 소수점을 막고
       있어서 실제로 반올림될 일은 없지만, 값이 어디서 오든 정수가 나가게 둔다.
       소수 칸(P)은 10^자릿수를 곱해 반올림한다(12.3*10 = 122.999…라 자르면 안 된다). */
    const d = VALVE_DECIMALS[field] ?? 0;
    const num = Math.round(Number(value) * 10 ** d);
    if (!Number.isFinite(num)) return;

    setWriteError('');
    // 소수 칸은 로그에 PLC 값(35) 대신 넣은 값(3.5)이 남도록 화면 값을 같이 넘긴다
    writeTag(AT_FOLDER_ID, VALVE_TAGS[field], num, true, d > 0 ? (num / 10 ** d).toFixed(d) : undefined)
      .catch((e) => setWriteError(`${VALVE_TAGS[field]} — ${e.message}`));
  };

  return (
    /* hmi-dark — 어두운 배경·유리 판은 scada.css의 공용 규칙이 맡는다.
       작화(파이프·밸브·모터)는 배경이 비어 있는 그림이라 그대로 얹힌다. */
    <div className="at-page hmi-dark">
      {/* 배관 부속을 초록으로 물들이는 색 행렬. CSS의 filter: url(#at-green)이 이걸 부른다.

          기성 필터로는 안 된다 — grayscale·sepia 따위에는 '초록으로'가 없고, hue-rotate로
          맞추면 원래 색(은회색·주황)마다 다른 색이 나온다.

          쓰는 색은 화면 램프의 초록 그대로다(scada.css의 .hmi-lampbox.is-on = #15803d
          = 0.0824 / 0.5020 / 0.2392). 그 색에 밝기(luminance)로 낸 배수를 곱한다.
          배수는 0.45 ~ 1.30이라 어두운 곳 rgb(9,58,27) ~ 밝은 곳 rgb(27,166,79)이고,
          전부 #15803d 계열 안에서만 오르내린다.

          CSS가 이 필터 앞에 contrast(1.8)을 먼저 건다. 원본이 밝은 은회색 좁은 범위라
          그냥 물들이면 안쪽 모양이 뭉개져 초록 덩어리로 보인다. 대비를 먼저 벌려 두면
          같은 배수 폭 안에서도 음영이 살아난다.

          여기까지 세 번 고쳤다. 밝기를 1.3배로 키워 초록 한 축에 실었더니 G가 최대치를
          넘겨 형광이 됐고, 배수 폭을 0.8~1.2로 줄였더니 색은 맞는데 모양이 안 보였다.
          폭을 넓히는 것으로 모양을 살리려 하면 하이라이트가 다시 튄다 — 폭 말고 대비로
          푸는 것이 요점이다.

          한 줄의 앞 셋은 (그 채널 값 × 0.85 × 밝기 계수 0.2126/0.7152/0.0722), 맨 뒤는
          (그 채널 값 × 0.45)인 고정분이다. A줄은 그대로 둔다 — 투명한 곳이 채워지면
          그림이 상자가 된다. */}
      <svg className="at-filter-defs" aria-hidden="true">
        <filter id="at-green" colorInterpolationFilters="sRGB">
          <feColorMatrix
            type="matrix"
            values="0.01489 0.05009 0.00506 0 0.03708
                    0.09072 0.30518 0.03081 0 0.22590
                    0.04323 0.14541 0.01468 0 0.10764
                    0       0       0       1 0"
          />
        </filter>
        {/* 빨강 — 질소발생기 압력 스위치·솔밸브가 0일 때. 위 초록과 같은 계산을 화면 램프의
            빨강(#dc2626)에 실은 것이다(구동화면 #dr-red와 같은 값). */}
        <filter id="at-red" colorInterpolationFilters="sRGB">
          <feColorMatrix
            type="matrix"
            values="0.15591 0.52448 0.05295 0 0.38824
                    0.02693 0.09059 0.00915 0 0.06706
                    0.02693 0.09059 0.00915 0 0.06706
                    0       0       0       1 0"
          />
        </filter>
      </svg>

      <div className="at-stage" ref={stageRef}>
        {/* left:50% + 음수 margin으로 가운데를 맞춰 두고 transform-origin: top center로
            줄이기 때문에, 배율이 바뀌어도 가운데에 머문다.
            배율을 재기 전(0) 한 프레임은 원본 크기로 번쩍이지 않게 숨긴다. */}
        <div
          className={`at-stage-inner${fittingClasses}${beaconClass}`}
          style={{
            width: STAGE_W,
            height: STAGE_H + gap,
            '--at-gap': `${gap}px`,
            '--at-valve-scale': valveLayout.scale,
            '--at-valve-shift': `${valveLayout.shift}px`,
            '--at-cond-scale': condFit(gap),
            marginLeft: -STAGE_W / 2,
            transform: `scale(${scale})`,
            visibility: scale ? 'visible' : 'hidden',
          }}
        >
          {/* lang — 언어가 바뀌면 그림 위 툴팁을 새 언어로 다시 그리게 한다(AtmosphereOverview 참고) */}
          <AtmosphereOverview valveSpinning={valveSpinning} lang={i18n.language} />

          <div className="at-overlay">
            {/* 설비 제목판 + OPEN/CLOSE — 두 칸 다 램프다. OPEN은 초록, CLOSE는 빨강으로
                켜지고, 각자 자기 램프 태그만 본다(서로를 보고 그리지 않는다). 둘 다 0이면
                둘 다 꺼진 채로 둔다 — 동작 중이거나 어느 쪽도 아닌 상태를 그대로 보여준다.
                명령 태그가 있는 설비는 그 램프가 버튼도 겸한다(모양은 같다). */}
            {DEVICE_PANELS.map((d) => (
              <Fragment key={d.key}>
                {/* at-dev--<key> — 설명서(guideSteps)가 발생기와 질소발생기를 따로 짚으려고 쓴다
                    (둘 다 at-plate--gen이라 그것만으로는 구분이 안 된다) */}
                <span className={`at-plate at-plate--${d.tone} at-dev--${d.key}`} style={d.plate}>
                  {t(`device.${d.label ?? d.key}`)}
                </span>
                {d.state && (
                  <span className={`at-openclose at-dev--${d.key}`} style={d.state}>
                    {cmdButtons(d.onCmd, d.offCmd, t('common:term.open'), t('common:term.close'), d.momentary)}
                  </span>
                )}
                {/* 상자 안 ON/OFF — 위 OPEN/CLOSE와 같은 동작, 태그만 다르다(블로워만, DEVICE_PANELS의 boxState) */}
                {d.boxState && (
                  <span className="at-openclose at-openclose--box" style={d.boxState}>
                    {cmdButtons(d.boxOnCmd, d.boxOffCmd, t('common:term.run'), t('common:term.stop'), d.momentary)}
                  </span>
                )}
              </Fragment>
            ))}

            {/* 압력·SOL 상태 램프 — 설명 글씨가 아니라 상태를 알리는 램프다(글씨도 값 따라 바뀜) */}
            {PIPE_LABELS.map((l) => {
              const ps = pipeState(l);
              return (
                <span
                  className={`at-pipe-label hmi-lampbox${ps.cls}`}
                  key={l.key}
                  data-tag={l.tag}
                  title={t('pipeTip', {
                    tag: l.tag,
                    on: t(`pipe.${l.kind}.on`),
                    off: t(`pipe.${l.kind}.off`),
                    g: l.greenWhen === TAG_OFF ? 0 : 1,
                    r: l.greenWhen === TAG_OFF ? 1 : 0,
                  })}
                  /* 가운데 맞춤(translateX(-50%))은 CSS(.at-pipe-label)가 한다 —
                     인라인 transform으로 두면 좁은 화면에서 판을 키우는 규칙이 먹지 않는다
                     (인라인이 스타일시트를 이긴다). */
                  style={{ left: l.cx, top: l.top }}
                >
                  {ps.text}
                </span>
              );
            })}

            {/* 컨트롤 모터 % — 표시 전용. 가운데 맞춤은 CSS(.at-motor-pct)가 한다(위 배관 라벨과 같은 이유) */}
            {MOTOR_PCT.map((m) => (
              <span
                key={m.key}
                className="at-val at-motor-pct"
                data-tag={m.tag}
                title={t('motorPctTip', { name: t(`motorPct.${m.key}`), tag: m.tag })}
                style={{ left: m.cx, top: m.top }}
              >
                {o2Text(m.tag)}<em>%</em>
              </span>
            ))}

            <span className="at-plate at-plate--furnace" style={FURNACE_PLATE}>
              {t('furnace')}
            </span>

            {/* O2 SENSOR — PLC가 주는 값이라 표시 전용 */}
            {/* RX가스 발생기 값 네 줄 — 이름 / 검은 값칸 / 단위 */}
            <div className="at-gen-vals" style={GEN_VALUES_BOX}>
              {GEN_VALUES.map((g) => (
                <div className="at-gen-val" key={g.key}>
                  {/* 이름은 다른 이름판과 같은 판(at-plate) — 색만 이 네 칸 전용(at-plate--genval, 2026-12-28) */}
                  <span className="at-plate at-plate--genval at-gen-val-label">{t(`genVal.${g.key}`)}</span>
                  <em
                    className="at-val"
                    data-tag={g.tag}
                    title={t('genValTip', { name: t(`genVal.${g.key}`), tag: g.tag })}
                  >
                    {genText(g)}
                  </em>
                  <em className="at-o2-unit">{g.unit}</em>
                </div>
              ))}
            </div>

            {O2_ROWS.map((o) => (
              <span
                key={o.key}
                className={`at-o2 at-o2--${o.tone}`}
                style={{ left: O2_PANEL.left, top: o.top }}
              >
                <em className="at-plate at-plate--o2" style={{ width: O2_PANEL.titleWidth }}>
                  {t('o2Title')}
                </em>
                <em
                  className="at-val"
                  style={{ width: O2_PANEL.valueWidth }}
                  data-tag={o.tag}
                  title={t(`${o.key}Tip`)}
                >
                  {o2Text(o.tag)}
                </em>
                <em className="at-o2-unit">mmV</em>
              </span>
            ))}

            <div className="at-slot at-slot--valve" style={SLOTS.valve} ref={valveRef}>
              {/* 자동/수동 모드는 토글 버튼 하나다(handleTogglePress — 지금 값의 반대를 보낸다).
                  나머지 칸은 VALVE_TAGS의 값 태그를 읽고 쓴다. */}
              <AtmosValvePanel
                data={valve}
                tags={VALVE_TAGS}
                lampTag={VALVE_LAMP}
                modeCmd={VALVE_MODE_CMD}
                onChange={handleValveChange}
                values={tagValues}
                onPress={handleTogglePress}
                heldTag={heldTag}
                armedTag={armedTag}
                holdMs={holdMs}
              />
            </div>

            <div className="at-slot at-slot--cond" style={SLOTS.cond}>
              <AtmosConditionPanel conditions={conditions} />
            </div>
          </div>
        </div>
      </div>

      {/* 값 수신 실패·쓰기 실패 안내 — 값이 '---'로 굳거나 버튼을 눌렀는데 아무 일도
          없을 때 이유가 보여야 한다. 쓰기 실패를 먼저 띄운다(방금 한 조작이라서). */}
      {(writeError || tagValueError) && (
        <div className="hmi-toast">{writeError || tagValueError}</div>
      )}
    </div>
  );
}
