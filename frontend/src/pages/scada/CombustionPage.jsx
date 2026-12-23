import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import CombustionOverview from '../../components/scada/CombustionOverview';
import HmiTable from '../../components/scada/HmiTable';
import { LedInput } from '../../components/scada/HmiParts';
import ZoneBurnerModal from '../../components/scada/ZoneBurnerModal';
import { useStageStretch } from '../../components/scada/useStageScale';
import useFolderTagValues from '../../components/scada/useFolderTagValues';
import useAlarmList from '../../components/scada/useAlarmList';
import {
  lampClassOf, lampOf, tagState, writeTag, TAG_OFF, TAG_ON, TAG_UNKNOWN,
} from '../../api/scada/foldertagApi';
import { useHoldMs } from '../../components/scada/HoldMsContext';
import { beginPress, endPress } from '../../components/scada/pressGuard';
import { ALL_PURGE_TAGS, purgeState } from '../../components/scada/purgeLamp';
import {
  ZONE_BOTTOM, ZONE_TOP,
  FIRE_TAGS, FITTING_TAGS, THUNDER_TAGS, VALVE_TAGS, fireHideClass, fireTag, fittingRedClass,
  thunderHideClass, thunderTag, valveOnClass, valveTag, ZONE_HOT_TAGS, zoneAtPos, zoneHotClass,
  botNoAt, topNoAt,
} from '../../components/scada/combustionArtTags';
// 작화 도구가 뽑아준 설비 그림 스타일. 우리 CSS보다 먼저 깐다.
import './combustionOverview.css';
import './CombustionPage.css';

/* ===========================================================================
   연소화면

   설비 그림은 작화 원본(CombustionOverview + combustionOverview.css)을 그대로 쓰고,
   그 위에 개도·존 PV/SV·조작판을 얹는다.

   원본이 2101x532px 고정 크기다. 가로가 약 4:1로 길어 구동화면처럼 가로 기준으로
   배율을 잡는다. 얹는 것들도 같이 줄어들어야 하므로 스케일 안쪽에 두고, 위치는 전부
   그림 좌표계(2101x532) 기준 px로 적는다.

   값은 아직 전부 더미다. PLC 연동 때 state 자리만 폴링 결과로 바꾸면 된다.

   화면 글자(설비 이름·램프·툴팁)는 사전 i18n/{ko,en}/combustion.json에 있다. 아래 표에는
   위치와 태그만 두고 글자는 키로 찾는다 — 설비판 device.<key>, 램프 lamp.<태그>,
   조작판 제목 action.<key>.
   =========================================================================== */

/* 작화 그림 자체는 1155x469다.
   무대를 1400으로 더 넓게 잡는 이유는, 사진에서 연소 BLOWER 패널이
   그림 오른쪽 "바깥"에 놓이기 때문이다. 그 자리(1155~1400)를 미리 비워 둔다.

   ※ 크기를 잴 때 주의 — 이 작화는 rotate(-180deg) + transform-origin: 0 0 인 조각이
     많다. 그러면 left/top의 왼쪽·위쪽으로 그려져서, left+width로 폭을 재면 실제보다
     훨씬 크게 나온다(처음에 2101로 잘못 쟀다). 네 꼭짓점을 변환해서 재야 한다. */
const DRAW_W = 1279;   // 그림이 실제로 그려지는 폭 (0 ~ 1279)
const STAGE_W = 1285;  // 얹는 것이 전부 그림 안에 들어와서 그림 폭 그대로 쓴다

/* 그림 아래끝. 작화 조각 대부분이 transform-origin: 0 0 에 rotate(-180deg)라
   CSS의 top이 아래쪽 끝이고 실제 자리는 top-height ~ top 이다. 그래서 top만 봐도
   (469), top+height로 봐도(532) 둘 다 틀리고, 회전을 반영해 재면 475다.
   짧게 잡으면 아래가 잘리고, 길게 잡으면 그만큼 아래에 빈 띠가 생긴다.
   2026-12-01 → 470: obj 그림을 지운 뒤로는 맨 아래가 아래 줄 '다음 버너' 칸(440+29=469)이다.
   남던 빈 띠 6px을 거둬 그림 배율을 지키는 데 보탰다(위 TOP_DROP과 같은 이유). */
const STAGE_H = 470;

/* 예전에는 y가 음수인 조각(pipe135) 때문에 그림 전체를 39px 내려야 했다.
   지금 작화 CSS에는 음수 top이 하나도 없어서(최소 0) 내릴 필요가 없다 —
   0이 아니면 그만큼 위쪽에 빈 띠가 생기고 그림은 그만큼 눌린다. */
/* 2026-12-01 — 아래 경보 표를 3행으로 키우면서(.cb-bottom 88 → 125) 그림이 작아지지 않게,
   위 띠(MAIN GAS·밸브·압력 글씨·BLOWER)만 TOP_DROP만큼 내리고 내려가는 관 둘(pipe131·135)을
   그만큼 줄였다. 위가 비는 만큼 그림 전체를 올린다(DRAW_SHIFT 음수) — 무대가 그만큼 낮아도
   배율은 그대로다. 21이 상한이다: 더 내리면 압력 글씨(blowPre)가 위 '다음 버너' 칸(top 89)에 닿는다.
   내리는 규칙은 combustionOverview.css 맨 끝(--cb-top-drop)과 CombustionPage.css(.cb-dev, .cb-pipe-label). */
const TOP_DROP = 21;
const DRAW_SHIFT = -TOP_DROP;

// 무대는 그림만 담는다(개별연소 판은 무대 밖 .cb-zonebar).
const STAGE_TOTAL_H = DRAW_SHIFT + STAGE_H;

/* ---------------------------------------------------------------------------
   존 좌표 — 작화 CSS에서 확인한 실제 값

     상단 개도 for-N-zone-per : 중심 x 199 + (N-1)*147,  y  92~121
     하단 개도 rev-N-zone-per : 중심 x 267 + (i)*147,    y 466~496
     존 박스   zon-box        : x 120~1155, y 191~369
     MAIN GAS  main-gas       : x   0~ 378, y   0~ 93
     압력조절  gas-pre        : x 252~ 296, y   9~ 38
     솔밸브    gas-sol        : x 317~ 348, y   8~ 39
     오른쪽 배관 끝           : x 2101 (여기에 연소 BLOWER 패널이 붙는다)

   ※ 존 순서 — 화면 왼쪽이 1존, 오른쪽이 7존이다(2026-12-22. 12/02~12/22에는 반대였다).
     위 좌표의 N은 화면 왼쪽부터의 자리(칸)이고, 그 칸의 존은 zoneAtPos(N) = N이다.
     그래서 존 n을 그릴 때는 자리 zoneAtPos(n)의 x(topCx/botCx)를 쓴다.
     하단 개도는 작화 이름이 역순(rev-1이 맨 오른쪽)이라 작화 rev-N이 (8-N)존이다.
   ------------------------------------------------------------------------- */
const ZONES = [1, 2, 3, 4, 5, 6, 7];

/* 이 화면의 PLC 태그가 든 폴더 — ez_scada.folders.id.
   DB에 만든 행의 id와 반드시 같아야 한다. 틀리면 오류가 아니라 값이 안 오는
   형태로 조용히 실패하니(태그 0개 응답), 값이 전부 '모름'으로 나오면 여기를 먼저 본다. */
const CB_FOLDER_ID = 7;

const TOP_CX0 = 199;   // 상단 1존 중심
/* 하단 개도 박스도 상단과 같은 x에 있다(199, 346, … 1081).
   전에 267로 잡혀 있던 건 잘못 잰 값이다 — rev-* 조각은 transform-origin: 0 0 에
   rotate(-180deg)가 걸려 있어서, CSS의 left(1115)가 오른쪽 끝이고 실제 가운데는
   left - width/2 (1081)다. 그래서 글씨가 박스 오른쪽으로 68px(=박스 폭) 밀려 있었다. */
const BOT_CX0 = TOP_CX0;
const ZONE_STEP = 147;

/* n은 존 번호다 — 칸 자리는 zoneAtPos(n)(화면 왼쪽이 1존, 위 '존 순서' 참고) */
const topCx = (n) => TOP_CX0 + (zoneAtPos(n) - 1) * ZONE_STEP;
const botCx = (n) => BOT_CX0 + (zoneAtPos(n) - 1) * ZONE_STEP;

/* 2026-12-01 개도 칸을 밸브(obj, 지움) 자리로 옮겼다 — 위 줄은 30 내리고 아래 줄은 30 올렸다
   (combustionOverview.css의 for/rev-N-zone-per). 원래 96 / 442. */
const PER_TOP = 126;   // 상단 개도 글씨 top (박스 y 121~150 안쪽 — 아래 줄과 같은 높이에 오게)
const PER_BOT = 413;   // 하단 개도 글씨 top (박스 y 408~437 안쪽 — 회전 반영 후 실제 자리)

/* '다음 버너' 칸 — 예전 개도 칸 자리(위 y 92~121 / 아래 y 437~466) 근처에 둔다(2026-12-01 사용자 요청).
   다음에 켜질 버너 번호를 보여 줄 자리다. 아직 태그가 없어 번호는 '-'로 비워 둔다.
   가로 가운데는 개도 칸과 같은 topCx/botCx, 폭 72는 양옆 세로관(흰 관 ~163 / 노란 관 235~) 사이다.
   개도 칸과 모든 존에서 3 띄운다 — 위 89~118 | 3 | 개도 121~150, 아래 개도 408~437 | 3 | 440~469.
   (처음엔 92 / 437이라 존마다 간격이 0·1로 달라 몇 존은 두 칸이 붙어 겹쳐 보였다.) */
const NEXT_TOP = 89;
const NEXT_BOT = 440;

/* 존 박스(y 191~369) 안에서 이름표·PV·SV가 놓이는 높이.

   기준은 박스가 아니라 위아래 불꽃 사이다 — 위 불꽃 195~231, 아래 불꽃 327~363.
   (아래 불꽃은 rotate(-180deg) + transform-origin: 0 0 이라 CSS의 top:363이 아래 끝이고
   실제로는 327부터 올라온다. 박스 기준으로 잡으면 값 칸이 불꽃을 덮는다.)

   값 칸은 37px이다(CombustionPage.css의 padding 9px). 그래서
     제목 217~237 / PV 247~284 / SV 288~325
   가 되고, PV와 SV 사이 4px, SV 끝에서 아래 불꽃까지 2px이 남는다 — 여기가 한계다.
   더 내리면 SV가 불꽃을 덮는다. 내리고 싶으면 padding을 같이 줄여야 한다.

   칸 두께는 padding만 고치면 된다(top은 그대로 두고 아래로 자란다). 다만 더 키우면
   불꽃을 덮는다. 제목이 위 불꽃 안쪽까지 들어가 있는 것은 일부러 그렇게 둔 것이다:
   글자는 불꽃 위로 읽히지만 값 칸은 불투명 박스라 가린다.
   값을 고칠 때는 이 셋과 padding을 같이 봐야 한다. */
/* 버너 번호표 — 존 안에서 1번부터(8·8·8·7·7·7·8개). 번호 규칙은 combustionArtTags의
   topNoAt / botNoAt이 정한다: 위 줄 왼쪽부터 1번, 아래 줄 왼쪽부터 이어서
   (2026-12-22 사용자 지정 — 1존이면 위 1~4, 아래 5~8 / 4존이면 위 1~4, 아래 5~7).

   자리는 작화 CSS의 불꽃 left에서 잰 버너 가운데 x다.
     위 줄  for-fire-N : 가운데 = left + 8.5   → 왼쪽 첫 칸 157.5, 184.5, 212.5, 239.5
     아래 줄 rev-fire-N : 가운데 = left - 8.5   → 왼쪽 첫 칸 158.5, 185.5, 213.5, 240.5
     (아래 줄은 rotate(-180deg) + transform-origin: 0 0 이라 left가 오른쪽 끝이다)
   칸 간격은 147로 일정하고, 칸 안 간격은 4개짜리가 27·28·27, 3개짜리(4~6존 아래 줄)가 41·41이다.
   왼쪽 첫 칸이 1존이다 — 존 z의 칸은 zoneAtPos(z).

   번개가 위 줄은 불꽃 오른쪽 위, 아래 줄은 왼쪽 아래에 있어서 번호표는 그 반대편에 둔다 —
   위 줄은 불꽃 왼쪽 뿌리 옆, 아래 줄은 불꽃 오른쪽 뿌리 옆. 뿌리 높이라 존 이름표(217~)와
   SV 칸(~325)에 닿지 않는다. 불꽃이 꺼져도(숨겨져도) 번호표는 남는다. */
const BURNER_DX = { 4: [0, 27, 55, 82], 3: [0, 41, 82] };
const BURNER_TOP_CX0 = 157.5;
const BURNER_BOT_CX0 = 158.5;
const BURNER_TOP_Y = 197;   // 위 줄 번호표 top (불꽃 뿌리 195 바로 아래)
const BURNER_BOT_Y = 350;   // 아래 줄 번호표 top (불꽃 뿌리 363 바로 위)
const BURNER_NOS = ZONES.flatMap((z) => {
  const x0 = (zoneAtPos(z) - 1) * ZONE_STEP;
  // k는 0부터(왼쪽 끝) — topNoAt / botNoAt은 1부터 센다
  const top = BURNER_DX[ZONE_TOP[z - 1]].map((dx, k) => (
    { zone: z, no: topNoAt(z, k + 1), cx: BURNER_TOP_CX0 + x0 + dx, row: 'top' }
  ));
  const bot = BURNER_DX[ZONE_BOTTOM[z - 1]].map((dx, k) => (
    { zone: z, no: botNoAt(z, k + 1), cx: BURNER_BOT_CX0 + x0 + dx, row: 'bot' }
  ));
  return [...top, ...bot];
});

const ZONE_TITLE_TOP = 217;
const ZONE_PV_TOP = 247;
const ZONE_SV_TOP = 288;
const ZONE_BOX_W = 128;   // 존 하나가 쓰는 폭(간격 147보다 좁게 잡아 여백을 둔다)

/* 존 설정온도(SV) 허용 범위(℃) — 7개 존이 모두 같다.
   숫자패드가 이 범위를 벗어난 값은 확정하지 못하게 막는다. */
const ZONE_SV_MIN = 0;
const ZONE_SV_MAX = 1000;

/* (존 이름표·개별연소 판의 좌표 상수가 여기 있었는데, 그 판들이 무대 밖 .cb-zonebar로
   빠지면서 쓰이지 않게 되어 지웠다. 지금 위치는 CombustionPage.css의 .cb-zonebar가 잡는다.) */

/* 상단·우측 설비 패널. plate는 제목 띠, state는 그 아래 두 글자가 놓이는 자리다.

   onCmd/offCmd가 있으면 두 칸이 조작 버튼이 되고(누르면 그 태그에 1), 램프는
   명령 이름 + '_lamp'를 읽는다. 없으면 예전처럼 표시 전용 램프로 남는다 —
   태그가 준비된 설비만 하나씩 살릴 수 있게 이렇게 갈라 두었다. */
const DEVICE_PANELS = [
  {
    key: 'mainGas', tone: 'gas',   // MAIN GAS
    /* 2026-12-01 사용자 요청 — OPEN/CLOSE를 아래 존 '연소 ON/OFF'와 모든 폭에서 같은 크기로.
       버튼 한 칸 크기는 화면이 그 버튼을 재서 CSS 변수(--cb-btn-w/-h)로 넘기고, 판 폭(--cb-box-w =
       두 칸 + 사이 6 + 좌우 여백 15씩)도 거기서 나온다(CombustionPage.css의 .cb-stage-inner).
       1920 화면에서는 한 칸 63 → 판 162다. */
    /* 세로 자리는 아래 연소 BLOWER와 같다(2026-12-01) — 예전 top 2 / 40이면 버튼이 판 아래 테두리에
       1px로 붙어서, 크기가 같아도 BLOWER 버튼보다 커 보였다. */
    plate: { left: 15, top: 3, width: 'calc(var(--cb-box-w) - 30px)' },
    state: { left: 15, top: 36, width: 'calc(var(--cb-box-w) - 30px)' },
    on: 'common:term.open', off: 'common:term.close',   // 사전 키
    /* OPEN/CLOSE 램프가 따로 있다 — 두 칸이 서로를 보고 그리지 않고 각자 1일 때 켜진다.
       둘 다 0이면 둘 다 꺼진 채로 둔다(동작 중이거나 어느 쪽도 아닌 상태). */
    onCmd: 'main_gas_open_cmd',   // M320 / 램프 M620 — 1이면 초록
    offCmd: 'main_gas_close_cmd', // M321 / 램프 M621 — 1이면 빨강
  },
  /* 연소 BLOWER는 작화가 깔아둔 파란 패널 바탕(main-blower2, x 1117~1279 / y 0~64 — 12/01 전엔 1038~1279)
     위에 그대로 얹는다. main-blower1.png는 블로워 그림이 아니라 이 패널의 배경이다. */
  {
    key: 'blower', tone: 'blue',   // 연소 BLOWER
    /* 위 MAIN GAS와 같은 크기 규칙. 판은 오른쪽 끝(1279)에 붙어 있어서 폭이 바뀌면 왼쪽 끝
       (--cb-blower-left = 1279 - 판 폭)이 움직인다 — 1920 화면에서 1117. */
    plate: { left: 'calc(var(--cb-blower-left) + 15px)', top: 3, width: 'calc(var(--cb-box-w) - 30px)' },
    state: { left: 'calc(var(--cb-blower-left) + 15px)', top: 36, width: 'calc(var(--cb-box-w) - 30px)' },
    on: 'common:term.run', off: 'common:term.stop',   // 사전 키(한글 운전/정지, 영어 ON/OFF)
    /* MAIN GAS와 같은 구조 — ON/OFF 램프가 따로 있고 각자 1일 때 켜진다.
       이름이 cb_z1_b1_on_cmd(버너 "연소 ON")와 헷갈리지 않게 blower_로 뒀다. */
    onCmd: 'blower_on_cmd',   // M310 / 램프 M610 — 1이면 초록
    offCmd: 'blower_off_cmd', // M311 / 램프 M611 — 1이면 빨강
  },
  /* 연소 BLOWER 아래에 있던 버너 쿨링 판은 2026-11-18 사용자 요청으로 통째로 뺐다. */
];

/* 배관 부속 아래에 붙는 상태 램프. cx는 그 부속이 그려지는 가운데 x다.

   이 셋은 켜지고 꺼지는 램프가 아니라 늘 초록 아니면 빨강이고, 글씨도 값에 따라 바뀐다.
   셋 다 같은 규칙이다(11/03 사용자 지정):
     1 → 초록  압력 정상 / SOL열림
     0 → 빨강  압력 이상 / SOL닫힘
   값을 못 읽으면 점선(모름)에 '압력' / 'SOL'만 쓴다 — 정상/이상 어느 쪽도 단정하지 않는다.
   글씨는 사전 combustion.json의 pipe.<kind>.on/off/unknown.

   태그 이름(…_normal / …_close / …_abnormal)은 등록 당시 이름이라 뜻과 안 맞는 것이 있다
   (sol_close가 1이면 열림). 이름이 아니라 위 규칙을 따른다.

   zeroOn — 압력 넷은 2026-11-30부터 반대다(위 압력스위치 그림과 같이): 0 → 초록 압력 정상,
   1 → 빨강 압력 이상. SOL만 위 규칙 그대로다. */
const PIPE_LABELS = [
  { key: 'gasPre', cx: 273, top: 44, tag: 'main_gas_pressure_normal_lamp', kind: 'press', zeroOn: true },
  /* 압력 2·3 — 2026-11-27 추가(새 태그, 임시 M300). 1번과 같은 규칙·글씨다. 툴팁의 태그로 구분한다.
     cx는 그림 가운데(combustionOverview.css의 .gas-gov 주석). SOL도 그만큼 밀렸다(332 → 534). */
  { key: 'gasPre2', cx: 390, top: 44, tag: 'main_gas_pressure2_normal_lamp', kind: 'press', zeroOn: true },
  { key: 'gasPre3', cx: 466, top: 44, tag: 'main_gas_pressure3_normal_lamp', kind: 'press', zeroOn: true },
  { key: 'gasSol', cx: 534, top: 44, tag: 'main_gas_sol_close_lamp', kind: 'sol' },
  // 블로워 압력 조절밸브(blower-pre, x 917~961 / y 9~38) 바로 아래
  { key: 'blowPre', cx: 938, top: 48, tag: 'combustion_blower_pressure_abnormal_lamp', kind: 'press', zeroOn: true },
];

/* 좌측 하단 경보 목록 — 경보이력·구동화면과 같은 API(getAlarmList)를 최근 100건만 받아 쓴다.
   좁은 칸이라 컬럼을 줄였다. 컬럼이 바뀌면 표를 통째로 다시 만들기 때문에
   모듈 상수로 둔다(매 렌더 새 배열을 넘기면 표가 계속 재생성된다). 컬럼을 더하거나
   빼면 useAlarmList의 SHOWN_FIELDS도 같이 손봐야 한다 — 거기 없는 값은 바뀌어도
   화면이 갱신되지 않는다. 열 제목이 언어를 따르므로 t를 받아 만들고, 화면이 언어가
   바뀔 때만 새로 만든다(useMemo). */
/* narrow — 1100px 이하(태블릿). 표 글씨가 11px로 줄어(CombustionPage.css) 발생시각·경보상태에 여유가
   생기니 그만큼 경보주석에 넘긴다(2026-12-22 — 아래 조작판 버튼을 64px로 키우며 표가 좁아졌다).
   1024에서 잰 값: 발생시각 글자 103px, 경보상태 배지 최대 57px(영어 Cleared), 제목+정렬 화살표 약 70px. */
const NARROW_MQ = '(max-width: 1100px)';

const alarmColumns = (t, narrow) => [
  /* 최소 폭 합이 판 폭보다 크면 가로 스크롤이 생긴다. 합은 437px(145+92+100+100)이고,
     이 판은 2026-12-01부터 조작판이 쓰고 남은 폭을 다 가져가 1024 화면에서도 약 600px이다.

     발생시각만 145를 지킨다 — 'yyyy-MM-dd HH:mm:ss' 19자가 들어가야 해서 더 줄이면
     글자가 잘린다.

     남는 폭은 widthGrow 1:3으로 태그이름·경보주석이 나눠 갖는다(2026-12-01 태그이름을 2 → 1로
     줄이고 경보상태를 72 → 100으로 넓혔다). 태그이름 최소 92는 영어 제목 'Tag Name'이
     정렬 화살표와 같이 들어가는 폭이다. */
  { title: t('common:alarmCol.occurTime'), field: 'occurTimeStr', width: narrow ? 118 : 145, hozAlign: 'center' },
  { title: t('common:alarmCol.tagName'), field: 'tagName', minWidth: 92, widthGrow: 1, tooltip: true, hozAlign: 'center' },
  // msgShown — 화면 언어의 경보주석(useAlarmList가 붙인다. 영문이 비어 있으면 한글)
  { title: t('common:alarmCol.alarmMsg'), field: 'msgShown', minWidth: 100, widthGrow: 3, tooltip: true, hozAlign: 'center' },
  {
    /* 72px일 땐 제목('경보상태' + 정렬 화살표)이 '경보...'로 잘렸다 — 2026-12-01 요청으로 넓히고
       그만큼 태그이름 몫(widthGrow 2 → 1)을 줄였다 */
    title: t('common:alarmCol.status'), field: 'alarmStatus', width: narrow ? 80 : 100, hozAlign: 'center',
    // DB(vw_alarm_history)는 ACTIVE / CLEARED로 준다. ACTIVE만 빨간 '발생'이다.
    formatter: (cell) => (cell.getValue() === 'ACTIVE'
      ? `<span class="ht-badge on">${t('common:alarmCol.active')}</span>`
      : `<span class="ht-badge off">${t('common:alarmCol.cleared')}</span>`),
  },
];

/* 낮은 칸이라 페이지 넘김 줄이 자리를 너무 먹는다. 대신 세로 스크롤로 본다. */
const ALARM_OPTIONS = { pagination: false };

/* 존 전체의 연소 ON/OFF 명령 — ez_scada.folders_tags.name과 반드시 같아야 한다.
   개별 버너가 cb_z1_b1_on_cmd(1존 1번 버너)라, 존 전체는 버너 번호 자리에 burn을 넣어
   cb_z1_burn_on_cmd로 구분한다(M362~M375 / 램프 M662~M675 — 존마다 ON·OFF 두 칸씩).
   램프 이름은 여기에 '_lamp'를 붙인 것이고, 그 규칙은 foldertagApi의 lampOf가 갖고 있다. */
const zoneBurnCmd = (zone, action) => `cb_z${zone}_burn_${action}_cmd`;

/* 존 연소 두 칸. 서로를 보고 그리지 않고 각자 자기 램프 값만 본다.

   둘 다 자기 램프가 1일 때 색이 나온다 — ON은 초록, OFF는 빨강, 0이면 회색이다.
   (예전에는 OFF가 0일 때 빨강이었는데, 실주소(M662~M675)로 바꾼 뒤 PLC가 OFF 램프도
   걸렸을 때 1을 주므로 다른 ON/OFF 버튼과 같은 규칙으로 맞췄다 — 2026-10-30 요청)
   값을 못 읽으면 둘 다 점선(is-unknown)으로 '모름'을 표시한다. */
/* 글자는 combustion.json의 burn.<action>("연소\nON") */
const ZONE_BURN_BUTTONS = [
  { action: 'on', lit: ' is-on' },
  { action: 'off', lit: ' is-alarm' },
];

/* 화면 맨 아래 조작판 — 실화/버너 경보와 퍼지.

   칸이 세 종류다.
     kind: 'btn'  RESET — 누르는 버튼. 색은 값과 무관하게 늘 노랑이다(.cb-action-btn).
     cmd          램프이면서 버튼(전 존 퍼지의 시작/정지). 색은 _cmd_lamp가 정한다 —
                  1이면 lit 색(시작 초록 / 정지 빨강, 본판의 다른 ON/OFF와 같은 짝), 0이면 회색.
     tag          누를 수 없는 표시 램프. 값이 1이면 lit 색, 0이면 회색, 못 읽으면 점선.
     kind: 'purgeState'  전 존 퍼지 상태 램프 하나 — 두 태그로 준비/중/완료를 가른다.

   판 제목은 combustion.json의 action.<key>, 표시 램프 글자는 lamp.<태그>다.
   RESET 글자는 common:term.reset(text에 사전 키), 퍼지 버튼은 purgeBtn.<labelKey>다. */
const ACTION_PANELS = [
  {
    key: 'misfire',   // 실화 알람
    items: [
      { tag: 'misfire_alarm_misfire_lamp', lit: ' is-alarm' },   // 실화
      { text: 'common:term.reset', kind: 'btn', cmd: 'misfire_alarm_reset_cmd' },
    ],
  },
  {
    key: 'burner',    // 버너 알람
    items: [
      { tag: 'burner_alarm_abnormal_lamp', lit: ' is-alarm' },   // 이상
      { text: 'common:term.reset', kind: 'btn', cmd: 'burner_alarm_reset_cmd' },
    ],
  },
  {
    key: 'purge',     // 전 존 퍼지 (예전 ALL PURGE)
    items: [
      // 글자는 combustion.json의 purgeBtn.<labelKey> — "퍼지 시작" / "퍼지 정지"
      { labelKey: 'on', cmd: 'all_purge_on_cmd', lit: ' is-on' },
      { labelKey: 'off', cmd: 'all_purge_off_cmd', lit: ' is-alarm' },
      /* 퍼지 상태 램프 하나 — 2026-12-01 사용자 요청으로 준비·중·완료 램프 셋을 합쳤다.
         세 태그(M107 중 / M108 완료 / M109 준비)를 같이 보고 하나를 그린다.
         규칙은 개별연소 창의 존 퍼지 램프와 같아서 purgeLamp.js에 모았다. */
      { kind: 'purgeState', ...ALL_PURGE_TAGS },
    ],
  },
];

export default function CombustionPage() {
  /* 가로 기준으로 잡아 좌우 여백을 없앤다. 그림만 담으면 1285x508(약 2.5:1)이라
     1080 화면에서 아래 판들까지 세로가 맞는다. */
  /* 가로·세로를 각각 칸에 맞춘다 — 좌우 여백 없이 꽉 채우는 대신 그림이 조금 늘어난다.
     비율을 지키면(useStageScale) 아래 판들(.cb-zonebar 104 + .cb-bottom 96)이 세로를
     먼저 가져가는 만큼 그림이 작아지고 좌우가 비게 된다. */
  const [stageRef, scale] = useStageStretch(STAGE_W, STAGE_TOTAL_H);

  /* 존 '연소 ON/OFF' 버튼 한 칸의 실제 크기(화면 px). MAIN GAS·연소 BLOWER 버튼을 이것과
     같은 크기로 그리려고 잰다(2026-12-01 사용자 요청 — "모든 폭에서 같게").
     연소 ON/OFF는 배율 없는 무대 밖(.cb-zonebar)이라 폭·높이가 그림 배율과 따로 움직인다.
     그래서 상수로는 한 폭에서만 맞는다 — 실제 크기를 재서 무대 배율로 나눈 값을
     CSS 변수(--cb-btn-w/-h)로 무대에 넘긴다. 판·관·송풍기 자리도 이 값을 따라간다
     (CombustionPage.css의 .cb-stage-inner, combustionOverview.css의 main-gas2 / main-blower2). */
  const [zoneBtn, setZoneBtn] = useState(null);
  useEffect(() => {
    const el = document.querySelector('.cb-zonebar .cb-burn .cb-onoff > button');
    if (!el) return undefined;
    /* borderBoxSize는 transform 전 크기다 — 설명서를 열어 화면 전체(.hmi-shell)가 scale로
       줄어도 값이 안 바뀐다. 무대 배율(scale)도 transform 전 기준이라 그대로 나누면 된다.
       (getBoundingClientRect를 쓰면 껍데기 배율이 섞여 설명서를 연 동안 어긋난다.) */
    const ro = new ResizeObserver(([entry]) => {
      const box = entry.borderBoxSize?.[0];
      const w = box ? box.inlineSize : el.offsetWidth;
      const h = box ? box.blockSize : el.offsetHeight;
      if (w && h) setZoneBtn({ w, h });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const btnVars = zoneBtn && scale.x && scale.y
    ? {
      '--cb-btn-w': `${zoneBtn.w / scale.x}px`,
      '--cb-btn-h': `${zoneBtn.h / scale.y}px`,
    }
    : {};
  /* 아래 실화·버너 알람 판의 램프·RESET도 같은 크기로(2026-12-01 요청). 그 판은 연소 ON/OFF처럼
     배율 없는 무대 밖이라 잰 값을 그대로 넘긴다. */
  const bottomVars = zoneBtn
    ? { '--cb-zbtn-w': `${zoneBtn.w}px`, '--cb-zbtn-h': `${zoneBtn.h}px` }
    : undefined;

  const { t, i18n } = useTranslation('combustion');
  // 태블릿 폭(1100px 이하)인지 — 넘나들 때만 바뀐다
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW_MQ).matches);
  useEffect(() => {
    const mq = window.matchMedia(NARROW_MQ);
    const onChange = () => setNarrow(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  // 경보 목록 열 — 언어나 폭 구간이 바뀔 때만 새로 만든다(바뀌면 표가 다시 만들어진다)
  const alarmCols = useMemo(() => alarmColumns(t, narrow), [t, narrow]);
  // 누름 버튼 툴팁 — "태그 / 램프 … — N초 누르면 전송"
  const holdTip = (cmd) => t('common:hmi.holdSend', { cmd, lamp: lampOf(cmd), sec: holdMs / 1000 });

  /* PLC 상태·설정값. 지금은 사진과 같은 더미다(존 연소 ON/OFF는 태그가 붙어서 빠졌다). */
  const [devices] = useState({ mainGas: false, blower: false });

  /* 개별연소 모달을 띄운 존 번호. null이면 닫힘.
     존마다 창을 따로 두지 않고 번호만 바꿔 끼운다 — 내용이 존 번호로만 갈린다. */
  const [burnerZone, setBurnerZone] = useState(null);

  /* PLC 태그 값 — 이 화면이 한 번만 폴링해서 모달까지 같이 쓴다.
     모달이 따로 폴링하면 창을 열 때마다 요청이 하나 더 붙는다.

     조작 버튼을 누른 뒤에도 PLC를 따로 바로 읽지 않는다 — 바뀐 램프는 0.9초 폴링으로만
     들어온다(10/30 사용자 결정, foldertagApi의 PLC_POLL_MS). */
  const { values: tagValues, error: tagValueError } = useFolderTagValues(CB_FOLDER_ID);

  /* 위쪽 배관 부속 여섯 — 값이 1이면 초록, 0이거나 못 읽으면 빨강(빨강일 때만 클래스가 붙는다).
     압력스위치 넷(zeroGreen)은 반대로 0이면 초록, 1이거나 못 읽으면 빨강이다(2026-11-30).
     구동화면 화살표·모터와 같은 방식이다: 작화는 memo로 묶인 고정 그림이라 값을 넘기지
     않고, 무대에 클래스만 붙여서 실제로 색을 바꾸는 일은 CombustionPage.css가 맡는다.

     tagValues 아래에 두어야 한다 — 위에 두면 선언 전에 읽어서(TDZ) 렌더가 통째로 죽는다. */
  const fittingRedClasses = Object.entries(FITTING_TAGS)
    .filter(([, fitting]) => tagState(tagValues?.[fitting.tag]) !== (fitting.zeroGreen ? TAG_OFF : TAG_ON))
    .map(([cls]) => ` ${fittingRedClass(cls)}`)
    .join('');

  /* 불꽃 뒤 번개 53개 — 1이면 보이고 0이거나 못 읽으면 숨긴다.
     위 부속과 달리 색이 아니라 숨김이라, 꺼진 것들의 클래스를 모아 무대에 붙이고
     실제로 감추는 일은 combustionOverview.css가 맡는다. */
  const thunderHideClasses = Object.keys(THUNDER_TAGS)
    .filter((cls) => tagState(tagValues?.[thunderTag(cls)]) !== TAG_ON)
    .map((cls) => ` ${thunderHideClass(cls)}`)
    .join('');

  /* 존 불꽃 53개 — 번개와 같은 규칙·같은 방식이다(1이면 보이고 0이거나 못 읽으면 숨김). */
  const fireHideClasses = Object.keys(FIRE_TAGS)
    .filter((cls) => tagState(tagValues?.[fireTag(cls)]) !== TAG_ON)
    .map((cls) => ` ${fireHideClass(cls)}`)
    .join('');

  /* 버너 밸브 106개(가스·공기 x 53) — 1이면 초록, 0이거나 못 읽으면 빨강.
     번개와 반대로 '켜진 것'에 클래스를 붙인다 — 기본이 빨강이라 값을 받기 전에도 빨강이다.
     색을 바꾸는 일은 CombustionPage.css(filter: url(#cb-green) / #cb-red)가 맡는다. */
  const valveOnClasses = Object.keys(VALVE_TAGS)
    .flatMap((cls) => ['gas', 'air'].map((kind) => [cls, kind]))
    .filter(([cls, kind]) => tagState(tagValues?.[valveTag(cls, kind)]) === TAG_ON)
    .map(([cls, kind]) => ` ${valveOnClass(cls, kind)}`)
    .join('');

  /* 존 배경(zon-box-2를 7칸으로 나눈 판) — 구동화면 MAIN 존과 같은 main_zone1~7_lamp.
     1일 때만 주황 클래스가 붙고, 0과 못 읽음은 작화 그대로다. 색은 CombustionPage.css가 입힌다. */
  const zoneHotClasses = Object.entries(ZONE_HOT_TAGS)
    .filter(([, tag]) => tagState(tagValues?.[tag]) === TAG_ON)
    .map(([n]) => ` ${zoneHotClass(n)}`)
    .join('');

  const [writeError, setWriteError] = useState('');

  /* 조작 버튼을 이만큼 누르고 있어야 실제로 명령이 나간다(엔지니어링 화면의 누름 시간, 기본 2초).
     설비 명령이라 스치듯 눌린 것으로 밸브가 움직이면 안 된다 — 이 시간을 채우는 동안
     버튼에 진행 바가 차고, 그 전에 떼면 아무것도 보내지 않는다.
     CSS 애니메이션 길이도 이 값을 inline style로 받아 간다(두 곳에 적어 두면 어긋난다). */
  const holdMs = useHoldMs();

  // 지금 누르고 있는 태그 — 진행 바를 그리는 데 쓴다(비활성화에는 쓰지 않는다)
  const [heldTag, setHeldTag] = useState('');
  // 누름 시간을 채워서 실제로 1이 나간 태그
  const [armedTag, setArmedTag] = useState('');

  /* 누름 상태를 ref로도 들고 있는다. window 이벤트 핸들러가 state를 보면 첫 렌더의
     값에 갇히고, 뗌을 놓치면 비트가 1로 남는다. */
  const heldRef = useRef(null);
  const armedRef = useRef(false);
  const holdTimerRef = useRef(null);
  /* 쓰기 순서를 지키기 위한 사슬. 1과 0을 각각 따로 보내면 0이 먼저 도착해서
     비트가 1로 남을 수 있다 — 1이 끝난 뒤에 0을 보낸다. */
  const chainRef = useRef(Promise.resolve());

  /** 명령 태그의 램프 상태 → 클래스. 켜졌을 때 무슨 색인지, 몇일 때 켜지는지는 부르는 쪽이 정한다. */
  const lampClass = (cmdName, onClassName, litWhen) =>
    lampClassOf(tagValues, cmdName, onClassName, litWhen);

  /** 배관 부속 아래 램프 — 이름 자체가 상태값이라(_cmd가 없다) 값을 바로 읽는다.
      늘 초록 아니면 빨강이고, 못 읽을 때만 점선이다. */
  /** 배관 상태 램프 — 1이면 초록·on 글씨, 0이면 빨강·off 글씨, 못 읽으면 점선·unknown 글씨 */
  const pipeState = (l) => {
    const st = tagState(tagValues?.[l.tag]);
    if (st === TAG_UNKNOWN) return { cls: ' is-unknown', text: t(`pipe.${l.kind}.unknown`) };
    return st === (l.zeroOn ? TAG_OFF : TAG_ON)
      ? { cls: ' is-on', text: t(`pipe.${l.kind}.on`) }
      : { cls: ' is-alarm', text: t(`pipe.${l.kind}.off`) };
  };

  /** 하단 조작판의 표시 램프 — 1이면 그 칸의 lit 색, 0이면 회색, 못 읽으면 점선. */
  const actionLampClass = (it) => {
    const st = tagState(tagValues?.[it.tag]);
    if (st === TAG_UNKNOWN) return ' is-unknown';
    return st === TAG_ON ? it.lit : '';
  };

  /* 누르는 순간에는 아무것도 보내지 않는다 — holdMs를 채워야 1이 나간다.
     그 뒤로는 싸이몬의 Bit_Momentary와 같다(떼면 0). */
  const handlePress = (name) => {
    if (heldRef.current) return;   // 두 개를 동시에 누르는 상황은 만들지 않는다
    heldRef.current = name;
    armedRef.current = false;
    setHeldTag(name);
    setArmedTag('');
    setWriteError('');

    holdTimerRef.current = setTimeout(() => {
      armedRef.current = true;
      // 지금부터 이 버튼의 0이 나가야 한다 — 그 전에는 로그인 화면으로 넘어가지 않는다(pressGuard)
      beginPress();
      setArmedTag(name);
      chainRef.current = writeTag(CB_FOLDER_ID, name, 1)
        .catch((e) => setWriteError(`${name} — ${e.message}`));
    }, holdMs);
  };

  const handleRelease = () => {
    const name = heldRef.current;
    if (!name) return;
    heldRef.current = null;
    setHeldTag('');
    setArmedTag('');

    clearTimeout(holdTimerRef.current);
    holdTimerRef.current = null;

    // 누름 시간을 못 채웠으면 1을 보낸 적이 없으니 0도 보낼 필요가 없다
    if (!armedRef.current) return;
    armedRef.current = false;

    /* 1이 실패했어도 0은 보낸다 — 나갔는지 안 나갔는지 모르는 상태로 두는 것보다
       확실히 내리는 쪽이 안전하다.
       log=false: 이 0은 사람이 한 조작이 아니라 누름의 자동 해제다. 기록하면
       버튼 한 번에 로그가 두 줄씩 쌓여서 "누가 무엇을 눌렀나"가 안 보인다. */
    chainRef.current = chainRef.current
      .then(() => writeTag(CB_FOLDER_ID, name, 0, false))
      .catch((e) => setWriteError(t('common:hmi.releaseFailed', { name, msg: e.message })))
      .finally(endPress);
  };

  /* 뗌을 버튼이 아니라 window에서 받는다.
     손가락이 버튼 밖으로 나가서 떼도, 창이 포커스를 잃어도(탭 전환·알림창·화면보호기)
     반드시 0이 나가게 하려는 것이다. 버튼의 onPointerUp만 믿으면 그런 경우에 비트가
     1로 남는다 — 설비 명령에서는 그게 사고다.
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
      release();   // 화면을 떠날 때 누르고 있던 것이 있으면 내린다
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* 존 PV/SV — 온도제어·구동화면과 같은 PLC 주소를 본다(1존 PV R100 / Working SV R102 / 설정 SV R120).
     세 화면이 같은 값을 보므로 한 곳에서 SV를 바꾸면 나머지에도 1초 안에 반영된다.
     값을 못 받았으면 0이 아니라 '---'로 둔다 — 읽지 못한 온도를 0으로 그리면
     노가 식은 것으로 오해한다. */
  const zoneTag = (n, suffix) => `tic_z${n}_${suffix}`;
  // 다음에 켜질 버너 번호 — 존마다 하나(위아래 줄이 같은 값을 보여 준다)
  const nextBurnerTag = (n) => `cb_z${n}_next_burner`;

  const zoneText = (n, suffix) => {
    const v = tagValues?.[zoneTag(n, suffix)];
    return v == null || v === '' ? '---' : String(v);
  };

  /* 표시는 tic_zN_sv(Working SV, 실제 적용 중인 목표값), 입력은 tic_zN_sv_cmd(설정 SV).
     램프 프로그램이 돌면 930을 넣어도 표시는 850→880→910으로 따라 올라간다. */
  const handleZoneSv = (n, value) => {
    const num = Math.round(Number(value));
    if (!Number.isFinite(num)) return;

    setWriteError('');
    writeTag(CB_FOLDER_ID, `tic_z${n}_sv_cmd`, num)
      .catch((e) => setWriteError(`tic_z${n}_sv_cmd — ${e.message}`));
  };

  /* 좌측 하단 경보 목록. 최근 100건을 5초마다 다시 받는다 — 화면을 켜 둔 채로 새 경보가
     떠야 하기 때문이다. 범위 지정은 경보이력 화면 몫이다. */
  const { alarms, error: alarmError } = useAlarmList();

  return (
    /* hmi-dark — 어두운 배경·유리 판은 scada.css의 공용 규칙이 맡는다.
       작화(노란 가스관·흰 공기관·불꽃)는 배경이 비어 있어 그대로 얹힌다. */
    <div className="cb-page hmi-dark">
      {/* 배관 부속을 빨갛게 만드는 색 행렬. CSS의 filter: url(#cb-red)가 이걸 부른다.

          기성 필터로는 안 된다 — grayscale·sepia 따위에는 '빨강으로'가 없고, hue-rotate로
          맞추면 원래 색(주황·파랑·은색)마다 다른 색이 나온다. 그래서 밝기(luminance)만
          남기고 그 밝기를 빨강 한 축에 싣는다. 어떤 색에서 출발하든 같은 빨강이 되고
          명암이 남아서, 빨개져도 밸브·송풍기 모양으로 보인다.

          가로줄이 결과의 R·G·B·A다. R줄은 밝기 계수(0.2126/0.7152/0.0722)에 1.4를 곱해
          조금 밝은 빨강으로 띄우고, G·B줄은 같은 계수의 0.25배만 남겨 붉은 기를 준다.
          A줄은 그대로 둔다 — 투명한 곳이 검게 채워지면 그림이 상자가 된다.
          (예: 가스 배관의 주황 #ffb300 → 약 #ff2d2d) */}
      <svg className="cb-filter-defs" aria-hidden="true">
        <filter id="cb-red" colorInterpolationFilters="sRGB">
          <feColorMatrix
            type="matrix"
            values="0.29764 1.00128 0.10108 0 0
                    0.05315 0.17880 0.01805 0 0
                    0.05315 0.17880 0.01805 0 0
                    0       0       0       1 0"
          />
        </filter>
        {/* 버너 밸브가 열렸을 때의 초록. 빨강과 같은 방식(밝기를 한 축에 싣기)이되
            초록 줄을 0.95배로만 실어 형광이 되지 않게 했다(분위기화면 at-green에서 겪은 일).
            R은 밝기 x 0.2, B는 x 0.45를 남겨 #2bcc60 근처의 초록이 된다. */}
        <filter id="cb-green" colorInterpolationFilters="sRGB">
          <feColorMatrix
            type="matrix"
            values="0.04252 0.14304 0.01444 0 0
                    0.20197 0.67944 0.06859 0 0
                    0.09567 0.32184 0.03249 0 0
                    0       0       0       1 0"
          />
        </filter>
      </svg>

      {/* 줄인 뒤의 실제 높이만큼만 자리를 차지하게 한다 */}
      {/* 높이를 인라인으로 못박지 않는다 — 남는 세로를 그대로 차지해야 그 크기를 재서
          배율을 낼 수 있다(높이를 배율로 정하면 서로를 참조해 0에서 못 벗어난다). */}
      <div className="cb-stage" ref={stageRef}>
        <div
          className={`cb-stage-inner${fittingRedClasses}${thunderHideClasses}${fireHideClasses}${valveOnClasses}${zoneHotClasses}`}
          style={{
            width: STAGE_W,
            height: STAGE_TOTAL_H,
            transform: `scale(${scale.x}, ${scale.y})`,
            visibility: scale.x ? 'visible' : 'hidden',
            '--cb-top-drop': `${TOP_DROP}px`,
            ...btnVars,
          }}
        >
          {/* 그림과 오버레이를 함께 내려서 y가 음수인 조각(pipe135)이 안 잘리게 한다.
              이 안쪽은 좌표가 작화 원본 기준 그대로다. */}
          <div className="cb-shift" style={{ top: DRAW_SHIFT }}>
            {/* lang — 언어가 바뀌면 그림 위 툴팁을 새 언어로 다시 그리게 한다(CombustionOverview 참고) */}
            <CombustionOverview lang={i18n.language} />

          <div className="cb-overlay">
            {/* ── 설비 제목판 + 상태 두 글자 ── */}
            {DEVICE_PANELS.map((d) => (
              /* key별 클래스를 같이 준다 — 화면 설명서(guideSteps)가 판을 하나씩 짚을 때
                 이 이름으로 집어낸다(ACTION_PANELS와 같은 방식). */
              <span className={`cb-dev cb-dev--${d.key}`} key={d.key}>
                <em className={`cb-plate cb-plate--${d.tone}`} style={d.plate}>{t(`device.${d.key}`)}</em>

                {/* 두 칸 다 램프다. 걸린 쪽만 켜진다 — on쪽은 초록, off쪽은 빨강.
                    명령 태그가 있는 설비는 그 램프가 버튼도 겸한다(모양은 같다). */}
                <em className="cb-onoff" style={d.state}>
                  {d.onCmd ? (
                    <>
                      {/* holdMs만큼 누르면 1, 떼면 0. 뗌은 window가 받는다.
                          disabled를 걸지 않는 이유: 비활성 요소는 뗌 이벤트를 못 받아서
                          비트가 1로 남는다. */}
                      <button
                        type="button"
                        className={`hmi-lampbox${lampClass(d.onCmd, ' is-on', d.onLitWhen)}`
                          + (heldTag === d.onCmd ? ' is-held' : '')
                          + (armedTag === d.onCmd ? ' is-armed' : '')}
                        onPointerDown={() => handlePress(d.onCmd)}
                        data-tag={d.onCmd}
                        title={holdTip(d.onCmd)}
                      >
                        {t(d.on)}
                        {heldTag === d.onCmd && (
                          <span className="cb-hold-bar" style={{ animationDuration: `${holdMs}ms` }} />
                        )}
                      </button>
                      <button
                        type="button"
                        className={`hmi-lampbox${lampClass(d.offCmd, ' is-alarm')}`
                          + (heldTag === d.offCmd ? ' is-held' : '')
                          + (armedTag === d.offCmd ? ' is-armed' : '')}
                        onPointerDown={() => handlePress(d.offCmd)}
                        data-tag={d.offCmd}
                        title={holdTip(d.offCmd)}
                      >
                        {t(d.off)}
                        {heldTag === d.offCmd && (
                          <span className="cb-hold-bar" style={{ animationDuration: `${holdMs}ms` }} />
                        )}
                      </button>
                    </>
                  ) : (
                    /* 명령 태그가 없는 설비 — 더미값 표시 전용(지금은 해당 설비 없음) */
                    <>
                      <b className={`hmi-lampbox${devices[d.key] ? ' is-on' : ''}`}>{t(d.on)}</b>
                      <b className={`hmi-lampbox${devices[d.key] ? '' : ' is-alarm'}`}>{t(d.off)}</b>
                    </>
                  )}
                </em>
              </span>
            ))}

            {PIPE_LABELS.map((l) => {
              const ps = pipeState(l);
              return (
                <span
                  className={`cb-pipe-label hmi-lampbox${ps.cls}`}
                  key={l.key}
                  style={{ left: l.cx, top: l.top, transform: 'translateX(-50%)' }}
                  data-tag={l.tag}
                  title={t(l.zeroOn ? 'pipeTipZero' : 'pipeTip', {
                    tag: l.tag,
                    on: t(`pipe.${l.kind}.on`).replace('\n', ' '),
                    off: t(`pipe.${l.kind}.off`).replace('\n', ' '),
                  })}
                >
                  {ps.text}
                </span>
              );
            })}

            {/* ── 개도 % — 작화가 그려둔 박스 위에 글씨만 얹는다.
                온도제어의 출력(MV)과 같은 값이다(tic_zN_mv, D102/D122/…/D222).
                존마다 위·아래 두 곳에 같은 값을 보여준다 — 실제로 같은 태그다.

                덕분에 작화 이름이 역순인 문제(rev-1이 맨 오른쪽)를 신경 쓰지 않아도 된다.
                위아래가 같은 값이라 어느 쪽에 어느 존을 넣든 결과가 같기 때문이다. */}
            {/* cb-per--top — 위쪽 개도 줄을 가리키는 이름. 모양에는 안 쓴다(설명서는 12/02부터 .cb-per 위아래 둘 다 짚는다) */}
            {ZONES.map((n) => (
              <span
                className="cb-per cb-per--top"
                key={`top${n}`}
                style={{ left: topCx(n), top: PER_TOP }}
                data-tag={zoneTag(n, 'mv')}
                title={t('common:hmi.readOnly', { what: t('common:hmi.zoneMv', { n }), tag: zoneTag(n, 'mv') })}
              >
                {zoneText(n, 'mv')} %
              </span>
            ))}
            {/* ── 버너 번호표 — 위 BURNER_NOS 참고 ── */}
            {BURNER_NOS.map((b) => (
              <span
                className={`cb-burner-no is-${b.row}`}
                key={`burner${b.zone}-${b.no}`}
                style={{ left: b.cx, top: b.row === 'top' ? BURNER_TOP_Y : BURNER_BOT_Y }}
                title={t('art.burner', { zone: b.zone, no: b.no })}
              >
                {b.no}
              </span>
            ))}
            {ZONES.map((n) => (
              <span
                className="cb-per"
                key={`bot${n}`}
                style={{ left: botCx(n), top: PER_BOT }}
                data-tag={zoneTag(n, 'mv')}
                title={t('common:hmi.readOnly', { what: t('common:hmi.zoneMv', { n }), tag: zoneTag(n, 'mv') })}
              >
                {zoneText(n, 'mv')} %
              </span>
            ))}

            {/* ── 다음 버너 — 위 줄·아래 줄 각각. 존마다 태그 하나(cb_zN_next_burner)를 위아래가
                같이 본다(2026-12-01, 임시 주소 M300 — sql/next_burner_tags.sql). 못 읽으면 '-' ── */}
            {ZONES.flatMap((n) => [
              { key: `nt${n}`, left: topCx(n), top: NEXT_TOP, row: 'top' },
              { key: `nb${n}`, left: botCx(n), top: NEXT_BOT, row: 'bottom' },
            ].map((s) => {
              const tag = nextBurnerTag(n);
              const v = tagValues?.[tag];
              return (
                <span
                  className={`cb-next cb-next--${s.row}`}
                  key={s.key}
                  style={{ left: s.left, top: s.top }}
                  data-tag={tag}
                  title={t('nextBurner.tip', { n, row: t(`modal.${s.row}`), tag })}
                >
                  <span className="cb-next-label">{t('nextBurner.label')}</span>
                  <em className="cb-next-no">{v == null || v === '' ? '-' : String(v)}</em>
                </span>
              );
            }))}

            {/* ── 존 이름표 + PV/SV ── */}
            {ZONES.map((n) => (
              <span
                className="cb-zone-title"
                key={`zt${n}`}
                style={{ left: topCx(n), top: ZONE_TITLE_TOP, width: ZONE_BOX_W }}
              >
                {t('common:term.zone', { n })}
              </span>
            ))}
            {ZONES.map((n) => (
              <span
                className="cb-val-row"
                key={`pv${n}`}
                style={{ left: topCx(n), top: ZONE_PV_TOP, width: ZONE_BOX_W }}
              >
                <b>{t('common:term.pv')}</b>
                {/* 단위는 박스 밖에 — 아래 SV(LedInput)가 단위를 밖에 그려서 높이를 맞춘다 */}
                <em
                  className="cb-val is-pv"
                  data-tag={zoneTag(n, 'pv')}
                  title={t('common:hmi.readOnly', { what: t('pvWhat', { n }), tag: zoneTag(n, 'pv') })}
                >
                  {zoneText(n, 'pv')}
                </em>
                <em className="cb-unit">℃</em>
              </span>
            ))}
            {ZONES.map((n) => (
              <span
                className="cb-val-row"
                key={`sv${n}`}
                style={{ left: topCx(n), top: ZONE_SV_TOP, width: ZONE_BOX_W }}
              >
                <b>{t('common:term.sv')}</b>
                {/* 눌러서 숫자패드로 넣는다. 파란 박스 모양은 CombustionPage.css가 덮어쓴다. */}
                <LedInput
                  value={zoneText(n, 'sv')}
                  onChange={(v) => handleZoneSv(n, v)}
                  size="sm"
                  unit="℃"
                  label={t('common:hmi.zoneSv', { n })}
                  title={t('common:hmi.svIo', { show: `tic_z${n}_sv`, input: `tic_z${n}_sv_cmd` })}
                  min={ZONE_SV_MIN}
                  max={ZONE_SV_MAX}
                />
              </span>
            ))}

          </div>
          </div>
        </div>
      </div>

      {/* ===== 존 이름표 + 개별연소 판 =====
          무대 밖에 둔다. 안에 넣으면 무대가 세로로 길어져(1285x650) 배율이 높이에 묶이고
          좌우에 여백이 생긴다. 그림만 두면 1285x508이라 폭이 꽉 찬다.
          폭을 "줄인 그림과 똑같이" 잡아서, 존 위치를 %로 주면 그림과 정확히 맞는다. */}
      <div className="cb-zonebar">
        {ZONES.map((n) => (
          /* 존 기둥(topCx)에 맞춘다. botCx는 하단 개도 박스 좌표라 68px 오른쪽으로 치우쳐 있다. */
          <div
            className="cb-burn"
            key={`burn${n}`}
            style={{ left: `${(topCx(n) / STAGE_W) * 100}%`, width: ZONE_STEP * scale.x * 0.94 }}
          >
            {/* 맨 위에 'NO.N ZONE' 이름표가 하나 더 있었는데 지웠다 — 바로 아래 개별연소
                버튼에 같은 존 번호가 적혀 있어 같은 말을 두 번 하는 자리였다.
                그만큼 연소 ON/OFF가 위로 올라오고 개별연소 버튼이 높아진다. */}
            {/* 사진처럼 "연소"와 "ON/OFF"를 두 줄로 — 칸이 좁아 한 줄로는 안 들어간다
                (.hmi-lampbox에 white-space: pre-line이 걸려 있어 \n이 줄바꿈이 된다).

                본판의 MAIN GAS OPEN/CLOSE와 같은 모멘터리 버튼이다 — holdMs만큼
                누르면 1이 나가고 떼면 0이 나간다(뗌은 window가 받는다). 색은 누른 것과
                무관하게 PLC 램프가 정한다. disabled를 걸지 않는 이유는 위와 같다:
                비활성 요소는 뗌 이벤트를 못 받아서 비트가 1로 남는다. */}
            <span className="cb-onoff">
              {ZONE_BURN_BUTTONS.map((b) => {
                const cmd = zoneBurnCmd(n, b.action);
                return (
                  <button
                    type="button"
                    key={cmd}
                    className={`hmi-lampbox${lampClass(cmd, b.lit, b.litWhen)}`
                      + (heldTag === cmd ? ' is-held' : '')
                      + (armedTag === cmd ? ' is-armed' : '')}
                    onPointerDown={() => handlePress(cmd)}
                    data-tag={cmd}
                    title={holdTip(cmd)}
                  >
                    {t(`burn.${b.action}`)}
                    {heldTag === cmd && (
                      <span className="cb-hold-bar" style={{ animationDuration: `${holdMs}ms` }} />
                    )}
                  </button>
                );
              })}
            </span>
            {/* 이름표지만 누르면 그 존의 버너 4개 운전창이 열린다 */}
            <button
              type="button"
              className="cb-plate cb-plate--zone cb-plate--btn"
              onClick={() => setBurnerZone(n)}
            >
              {t('zoneBurners', { n })}
            </button>
          </div>
        ))}
      </div>

      {/* ===== 무대 밖 — 경보 목록과 조작판 (글씨가 배율에 안 눌리도록 밖에 둔다) ===== */}
      <div className="cb-bottom" style={bottomVars}>
        <div className="cb-alarm">
          {alarmError && <div className="cb-alarm-error">{alarmError}</div>}
          <HmiTable data={alarms} columns={alarmCols} options={ALARM_OPTIONS} height="100%" />
        </div>

        {ACTION_PANELS.map((p) => (
          /* key별 클래스를 같이 준다 — 화면 설명서(guideSteps)가 판을 하나씩 짚을 때 쓴다.
             (세 판 모두 칸이 연소 ON/OFF 크기로 고정이라 접는 판은 이제 없다 — 2026-12-01) */
          <div className={`cb-action cb-action--${p.key}`} key={p.key}>
            <span className="cb-plate cb-plate--action">{t(`action.${p.key}`)}</span>
            <div className="cb-action-row">
              {p.items.map((it) => {
                {/* RESET — 다른 momentary 버튼과 같다(2초 누르면 1, 떼면 0).
                    다른 점은 색이 값을 따르지 않고 늘 노랑이라는 것뿐이다. 눌렀는지는
                    누름 표시(is-held)와 진행 바로만 알린다. */}
                if (it.kind === 'btn') {
                  return (
                    <button
                      type="button"
                      key={it.text}
                      className={'cb-action-btn'
                        + (heldTag === it.cmd ? ' is-held' : '')
                        + (armedTag === it.cmd ? ' is-armed' : '')}
                      onPointerDown={() => handlePress(it.cmd)}
                      data-tag={it.cmd}
                      title={t('resetTip', { cmd: it.cmd, lamp: lampOf(it.cmd), sec: holdMs / 1000 })}
                    >
                      {t(it.text)}
                      {heldTag === it.cmd && (
                        <span className="cb-hold-bar" style={{ animationDuration: `${holdMs}ms` }} />
                      )}
                    </button>
                  );
                }

                /* 명령 태그가 붙은 칸(ALL PURGE의 ON/OFF)은 램프이면서 버튼이다.
                   본판 OPEN/CLOSE와 같은 모멘터리다: holdMs만큼 누르면 1, 떼면 0.
                   색은 누른 것과 무관하게 램프(_cmd_lamp)가 정한다.
                   disabled를 걸지 않는 이유도 같다 — 비활성 요소는 뗌 이벤트를 못 받아서
                   비트가 1로 남는다. */
                if (it.kind === 'purgeState') {
                  const ps = purgeState(tagValues, it);
                  return (
                    <span
                      className={`cb-action-lamp cb-purge-state hmi-lampbox${ps.cls}`}
                      key="purgeState"
                      data-tag={`${it.doing},${it.done},${it.ready}`}
                      title={t('purgeState.tip', { doing: it.doing, done: it.done, ready: it.ready })}
                    >
                      {t(`purgeState.${ps.key}`)}
                    </span>
                  );
                }

                if (it.cmd) {
                  const label = it.labelKey ? t(`purgeBtn.${it.labelKey}`) : it.text;
                  return (
                    <button
                      type="button"
                      key={it.cmd}
                      className={`cb-action-lamp hmi-lampbox${lampClass(it.cmd, it.lit)}`
                        + (heldTag === it.cmd ? ' is-held' : '')
                        + (armedTag === it.cmd ? ' is-armed' : '')}
                      onPointerDown={() => handlePress(it.cmd)}
                      data-tag={it.cmd}
                      title={holdTip(it.cmd)}
                    >
                      {label}
                      {heldTag === it.cmd && (
                        <span className="cb-hold-bar" style={{ animationDuration: `${holdMs}ms` }} />
                      )}
                    </button>
                  );
                }

                /* 나머지는 눌리는 것이 아니라 상태 표시라 button이 아닌 span이다. */
                return (
                  <span
                    className={`cb-action-lamp hmi-lampbox${actionLampClass(it)}`}
                    key={it.tag}
                    data-tag={it.tag}
                    title={t('litTip', { what: t(`lamp.${it.tag}`), tag: it.tag })}
                  >
                    {t(`lamp.${it.tag}`)}
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {burnerZone !== null && (
        <ZoneBurnerModal
          zone={burnerZone}
          values={tagValues}
          onPress={handlePress}
          heldTag={heldTag}
          armedTag={armedTag}
          holdMs={holdMs}
          onClose={() => setBurnerZone(null)}
        />
      )}

      {/* 쓰기 실패·값 수신 실패 안내. 화면 아래에 떠서 작화를 가리지 않는다 —
          버튼을 눌렀는데 아무 반응이 없을 때 이유를 알 수 있어야 한다. */}
      {(writeError || tagValueError) && (
        <div className="hmi-toast">{writeError || tagValueError}</div>
      )}
    </div>
  );
}
