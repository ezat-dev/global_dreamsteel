import { useTranslation } from 'react-i18next';
import CombustionOverview from './CombustionOverview';
import { LedInput } from './HmiParts';
import {
  lampClassOf, lampOf, tagState, TAG_OFF, TAG_ON, TAG_UNKNOWN,
} from '../../api/scada/foldertagApi';
import {
  ZONE_BOTTOM, ZONE_TOP,
  FIRE_TAGS, FITTING_TAGS, THUNDER_TAGS, VALVE_TAGS, fireHideClass, fireTag, fittingRedClass,
  thunderHideClass, thunderTag, valveOnClass, valveTag, ZONE_HOT_TAGS, zoneAtPos, zoneHotClass,
  botNoAt, topNoAt,
} from './combustionArtTags';
// 작화 도구가 뽑아준 설비 그림 스타일. 우리 CSS보다 먼저 깐다.
import '../../pages/scada/combustionOverview.css';
import '../../pages/scada/CombustionPage.css';

/* ===========================================================================
   연소 설비 그림 무대 — 연소화면과 자동승온 화면이 같이 쓴다(2026-12-28 연소화면에서 떼어 냄).

   작화 원본(CombustionOverview + combustionOverview.css) 위에 MAIN GAS·연소 BLOWER 판,
   배관 램프, 개도 %, 버너 번호표, 버너 제어 순서, 존 PV/SV를 얹는다. 그림 맨 아래가
   아래 줄 '버너 제어 순서' 칸이다. 무대 밖 판(연소화면의 개별연소·경보·조작판,
   자동승온 화면의 승온 표·시간·버튼)은 각 화면이 그린다.

   값은 연소화면 폴더(CB_FOLDER_ID) 것을 화면이 폴링해서 tagValues로 넘긴다.
   누름 버튼(OPEN/CLOSE·운전/정지)과 SV 입력은 onPress / onZoneSv로 화면에 돌려준다 —
   누름 시간·쓰기 사슬은 화면마다 하나여야 해서(동시에 둘을 못 누르게) 화면이 들고 있는다.

   배율도 화면이 정한다(stageRef·scale — useStageStretch). styleVars는 무대 안쪽에 얹을
   CSS 변수다(연소화면이 재서 넘기는 --cb-btn-w/-h. 안 넘기면 CombustionPage.css의 기본값).

   화면 글자(설비 이름·램프·툴팁)는 사전 i18n/{ko,en}/combustion.json에 있다. 아래 표에는
   위치와 태그만 두고 글자는 키로 찾는다 — 설비판 device.<key>, 램프 lamp.<태그>.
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

// 무대는 그림만 담는다(무대 밖 판은 화면마다 따로 그린다).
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

/* 연소화면의 PLC 태그가 든 폴더 — ez_scada.folders.id.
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

/* 글자 눌림 되돌리기 배율(--cb-fy)의 상한 — 무대 style 참고 */
const FY_MAX = 1.5;

const ZONE_TITLE_TOP = 217;
const ZONE_PV_TOP = 247;
const ZONE_SV_TOP = 288;
const ZONE_BOX_W = 128;   // 존 하나가 쓰는 폭(간격 147보다 좁게 잡아 여백을 둔다)

/* 존 설정온도(SV) 허용 범위(℃) — 7개 존이 모두 같다.
   숫자패드가 이 범위를 벗어난 값은 확정하지 못하게 막는다. */
const ZONE_SV_MIN = 0;
const ZONE_SV_MAX = 1000;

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

/* 명령 태그가 없는 설비 판의 표시값 — 지금은 그런 설비가 없다(둘 다 명령 태그가 있다) */
const NO_DEVICE_STATE = {};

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

/* 존 PV/SV 태그 — 온도제어·구동화면과 같은 PLC 주소를 본다(1존 PV R100 / Working SV R102 / 설정 SV R120). */
const zoneTag = (n, suffix) => `tic_z${n}_${suffix}`;
// 다음에 켜질 버너 번호(버너 제어 순서) — 존마다 하나(위아래 줄이 같은 값을 보여 준다)
const nextBurnerTag = (n) => `cb_z${n}_next_burner`;
/* 무화염 모드 램프 — 존마다 하나(1: 무화염, 0: 일반모드). 1존 M890 ~ 7존 M896(2026-12-30 사용자 표).
   존 이름 옆에 붙는다 — 무화염이면 빨강 '무화염모드', 일반이면 초록 '일반모드'(2026-12-30 사용자 지정), 못 읽으면 점선 */
const noFlameTag = (n) => `cb_z${n}_no_flame_mode_lamp`;

/* 존 '자동연소/수동연소' 버튼 한 칸 크기(화면 px)를 계산한다 — 연소화면이 그 버튼을 재서 넘기는
   MAIN GAS·연소 BLOWER 버튼 크기(--cb-btn-w/-h)와 같은 값. 자동승온 화면엔 그 버튼(.cb-zonebar)이
   없어서 이걸로 맞춘다(2026-12-30 — 안 넘기면 기본값 63×23이라 두 화면 판 크기가 달랐다).
   CombustionPage.css의 .cb-burn을 따른 식이라 그쪽을 고치면 여기도 고친다:
     판 폭 = ZONE_STEP × 배율 × 0.94 (CombustionPage.jsx의 .cb-burn width)
     칸 폭 = (판 폭 − 좌우 padding 10 − 테두리 2 − 두 칸 사이 gap 6) / 2
     칸 높이 = 두 줄 글자 — 36px, 태블릿 폭(≤1100px)은 글자 10px이라 26px
   1920·1366·1280·1100·1024에서 연소화면 실측(93·63·59·49·45 × 36/26)과 같다. */
const zoneBtnVars = (scale, narrow) => {
  if (!scale?.x || !scale?.y) return {};
  const w = (ZONE_STEP * scale.x * 0.94 - 18) / 2;
  const h = narrow ? 26 : 36;
  return { '--cb-btn-w': `${w / scale.x}px`, '--cb-btn-h': `${h / scale.y}px` };
};

export {
  CB_FOLDER_ID, STAGE_W, STAGE_TOTAL_H, ZONES, ZONE_STEP, topCx, zoneBtnVars,
};

export default function CombustionStage({
  stageRef, scale, styleVars, tagValues, onPress, heldTag, armedTag, holdMs, onZoneSv,
}) {
  const { t, i18n } = useTranslation('combustion');
  // 누름 버튼 툴팁 — "태그 / 램프 … — N초 누르면 전송"
  const holdTip = (cmd) => t('common:hmi.holdSend', { cmd, lamp: lampOf(cmd), sec: holdMs / 1000 });

  /* 위쪽 배관 부속 여섯 — 값이 1이면 초록, 0이거나 못 읽으면 빨강(빨강일 때만 클래스가 붙는다).
     압력스위치 넷(zeroGreen)은 반대로 0이면 초록, 1이거나 못 읽으면 빨강이다(2026-11-30).
     구동화면 화살표·모터와 같은 방식이다: 작화는 memo로 묶인 고정 그림이라 값을 넘기지
     않고, 무대에 클래스만 붙여서 실제로 색을 바꾸는 일은 CombustionPage.css가 맡는다. */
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

  /** 명령 태그의 램프 상태 → 클래스. 켜졌을 때 무슨 색인지, 몇일 때 켜지는지는 부르는 쪽이 정한다. */
  const lampClass = (cmdName, onClassName, litWhen) =>
    lampClassOf(tagValues, cmdName, onClassName, litWhen);

  /** 배관 상태 램프 — 1이면 초록·on 글씨, 0이면 빨강·off 글씨, 못 읽으면 점선·unknown 글씨.
      이름 자체가 상태값이라(_cmd가 없다) 값을 바로 읽는다. */
  const pipeState = (l) => {
    const st = tagState(tagValues?.[l.tag]);
    if (st === TAG_UNKNOWN) return { cls: ' is-unknown', text: t(`pipe.${l.kind}.unknown`) };
    return st === (l.zeroOn ? TAG_OFF : TAG_ON)
      ? { cls: ' is-on', text: t(`pipe.${l.kind}.on`) }
      : { cls: ' is-alarm', text: t(`pipe.${l.kind}.off`) };
  };

  /* 값을 못 받았으면 0이 아니라 '---'로 둔다 — 읽지 못한 온도를 0으로 그리면
     노가 식은 것으로 오해한다. */
  const zoneText = (n, suffix) => {
    const v = tagValues?.[zoneTag(n, suffix)];
    return v == null || v === '' ? '---' : String(v);
  };

  return (
    <>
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
            /* 글자 눌림 되돌리기 배율 — 세로가 짧은 화면(태블릿)에서 무대가 세로로만 더 줄면
               (scale.y < scale.x) 그림 위 글자·판에 세로로 이만큼 되키운다(CombustionPage.css 맨 아래).
               1.5에서 멈춘다 — 그 이상은 판이 원래 칸을 넘친다. PC처럼 세로가 넉넉하면 1(그대로). */
            '--cb-fy': scale.x && scale.y ? Math.min(Math.max(scale.x / scale.y, 1), FY_MAX) : 1,
            ...styleVars,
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
                 이 이름으로 집어낸다. */
              <span className={`cb-dev cb-dev--${d.key}`} key={d.key}>
                <em className={`cb-plate cb-plate--${d.tone}`} style={d.plate}>{t(`device.${d.key}`)}</em>

                {/* 두 칸 다 램프다. 걸린 쪽만 켜진다 — on쪽은 초록, off쪽은 빨강.
                    명령 태그가 있는 설비는 그 램프가 버튼도 겸한다(모양은 같다). */}
                <em className="cb-onoff" style={d.state}>
                  {d.onCmd ? (
                    <>
                      {/* holdMs만큼 누르면 1, 떼면 0. 뗌은 window가 받는다(화면 쪽).
                          disabled를 걸지 않는 이유: 비활성 요소는 뗌 이벤트를 못 받아서
                          비트가 1로 남는다. */}
                      <button
                        type="button"
                        className={`hmi-lampbox${lampClass(d.onCmd, ' is-on', d.onLitWhen)}`
                          + (heldTag === d.onCmd ? ' is-held' : '')
                          + (armedTag === d.onCmd ? ' is-armed' : '')}
                        onPointerDown={() => onPress(d.onCmd)}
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
                        onPointerDown={() => onPress(d.offCmd)}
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
                    /* 명령 태그가 없는 설비 — 표시 전용(지금은 해당 설비 없음) */
                    <>
                      <b className={`hmi-lampbox${NO_DEVICE_STATE[d.key] ? ' is-on' : ''}`}>{t(d.on)}</b>
                      <b className={`hmi-lampbox${NO_DEVICE_STATE[d.key] ? '' : ' is-alarm'}`}>{t(d.off)}</b>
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

            {/* ── 존 이름표(+ 무화염 모드 램프) + PV/SV ── */}
            {ZONES.map((n) => {
              const st = tagState(tagValues?.[noFlameTag(n)]);
              const mode = st === TAG_ON ? 'noFlame' : st === TAG_OFF ? 'normal' : 'unknown';
              return (
                <span
                  className="cb-zone-title"
                  key={`zt${n}`}
                  style={{ left: topCx(n), top: ZONE_TITLE_TOP, width: ZONE_BOX_W }}
                >
                  {t('common:term.zone', { n })}
                  <b
                    className={`cb-flame-mode hmi-lampbox${
                      mode === 'noFlame' ? ' is-alarm' : mode === 'normal' ? ' is-on' : ' is-unknown'}`}
                    data-tag={noFlameTag(n)}
                    title={t('flameMode.tip', { n, tag: noFlameTag(n) })}
                  >
                    {t(`flameMode.${mode}`)}
                  </b>
                </span>
              );
            })}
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
                {/* 눌러서 숫자패드로 넣는다. 파란 박스 모양은 CombustionPage.css가 덮어쓴다.
                    표시는 tic_zN_sv(Working SV), 입력은 tic_zN_sv_cmd(설정 SV) — 쓰기는 화면이(onZoneSv) */}
                <LedInput
                  value={zoneText(n, 'sv')}
                  onChange={(v) => onZoneSv(n, v)}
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
    </>
  );
}
