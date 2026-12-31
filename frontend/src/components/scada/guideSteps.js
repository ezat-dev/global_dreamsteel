/* ===========================================================================
   화면 설명서(ScreenGuide)의 단계 — 화면 key(scadaMenu의 key)마다 한 벌.

   한 단계 = { id, target?, split?, opens? }
     id     : 문구 키. 글자는 사전 guide.json의 <화면key>.<id>.title / .body 에 있다
              (body는 줄 배열 — 줄 수가 한/영 같아야 i18n:check를 통과한다).
     target : 짚을 곳의 CSS 선택자. 여러 개가 걸리면 모두를 감싸는 한 상자로 짚는다
              (예: '.dr-zone' → 1~7ZONE 전체). 없으면 짚지 않고 화면만 어둡게 둔다.
     split  : true면 걸린 요소마다 테두리를 따로 그린다 — 떨어져 있는 곳 둘을 한 상자로
              감싸면 그 사이까지 들어가는 경우(입구·출구 OP PANEL)에 쓴다.
     opens  : 눌러야 열리는 창 안을 짚을 때 — { trigger, check, close } 선택자 셋.
              그 단계에 오면 check가 없을 때 trigger를 눌러 창을 열고, opens가 같은 단계끼리는
              연 채로 넘어가며, 다른 단계로 넘어가거나 설명서를 닫으면 close를 눌러 닫는다.
              같은 창을 쓰는 단계들은 같은 객체를 써야 한다(같은 창인지 객체로 가린다).
              조회 권한이라 화면이 잠겨 있으면 trigger가 눌리지 않아 창이 안 열린다 — 그 단계는
              짚지 않고 설명만 나온다(그 사용자는 어차피 창을 쓸 수 없다).
     preview: 평소엔 안 보이는 것(경보일 때만 뜨는 띠 등)을 이 단계에서만 예시로 보여 줄 때 —
              이름 하나. 그 단계에 있는 동안 .hmi-root에 data-sg-preview="<이름>"이 붙고,
              화면 CSS가 그걸 보고 예시를 그린다. 값·PLC는 건드리지 않는다.
              진짜가 하나라도 떠 있으면 화면 CSS가 예시를 그리지 않는다(진짜와 섞이지 않게).
     previewShown: 예시가 실제로 그려졌을 때 보이는 요소의 선택자. 보일 때만 글 중 [[ex]]로
              시작하는 줄("지금 보이는 것은 예시")을 싣는다 — 진짜가 떠 있을 때 틀린 말을 하지 않게.

   선택자는 각 화면이 이미 쓰는 클래스 이름이다. 화면을 고치다 클래스 이름이 바뀌면
   그 단계는 오류 없이 "짚지 않는 카드"로 나온다 — 설명서를 열어 보면 바로 티가 난다.

   여기에 키가 있는 화면만 헤더에 ? 버튼이 생긴다(ScadaLayout).
   =========================================================================== */

/* 연소화면 1ZONE 개별연소 창 — 창 안을 짚는 단계들이 함께 쓴다 */
const CB_ZONE_MODAL = {
  trigger: '.cb-zonebar .cb-plate--btn',   // 첫 번째 = 1ZONE 개별연소
  check: '.cb-zmodal',
  close: '.cb-zmodal-close',
};

/* 알람화면 첫 칸의 설명·파일 창 — 칸(div)은 조회 권한이어도 눌려서 창이 열린다(보기만) */
const AL_DETAIL = {
  trigger: '.al-grid > .al-cell:first-child',
  check: '.ad-modal',
  close: '.ad-close',
};

/* 엔지니어링 기본 설정 탭 — 조작 설정 판이 이 탭에 있다. 닫을 것이 없어 close는 두지 않는다
   (설명서를 닫아도 기본 설정 탭에 그대로 둔다) */
const ENG_BASIC_TAB = {
  trigger: '.eng-tab[data-tab="basic"]',
  check: '.eng-section--operation',
};

/* 엔지니어링 버너제어 5~7존 탭 — 속도비 판이 이 탭에만 있다. 다른 단계로 가면 기본 설정 탭으로
   돌려놓는다(close) — 설명서 나머지가 기본 설정 탭을 짚는다 */
const ENG_BURNER_B_TAB = {
  trigger: '.eng-tab[data-tab="burnerB"]',
  check: '.eng-speed-panel',
  close: '.eng-tab[data-tab="basic"]',
};

const GUIDE_STEPS = {
  drive: [
    { id: 'intro' },
    // 입구(첫 판)와 출구(끝 판) — 윗줄 양 끝이라 따로 짚는다
    { id: 'opPanel', target: '.dr-top > .dr-panel:first-child, .dr-top > .dr-panel:last-child', split: true },
    { id: 'alarmSw', target: '.dr-alarm-sw' },
    { id: 'cond', target: '.dr-top > .dr-cond' },
    // 구동 박스 셋 + 쿨링챔버 순환 팬 아래 ON/OFF(같은 방식, 12/02 설명 추가) — 떨어져 있어 따로 짚는다
    { id: 'drivePanel', target: '.dr-drive, .dr-fan-btns', split: true },
    { id: 'zones', target: '.dr-zone' },
    { id: 'facilityOff', target: '.dr-note:has(.dr-note-lamp)' },
    { id: 'stage', target: '.dr-stage' },
    { id: 'alarms', target: '.dr-alarm' },
    /* 넓은 화면(1700px 넘음)에선 입구 판 | 최근 경보 | 출구 판 순서라, 한 상자로 묶으면 가운데
       경보 표까지 들어간다 — 따로 짚는다 */
    { id: 'boards', target: '.dr-board', split: true },
    { id: 'end' },
  ],
  combustion: [
    { id: 'intro' },
    /* .cb-dev 자체는 크기가 0인 묶음이고(안의 제목판·버튼이 각자 absolute) 그 안쪽을 짚는다 */
    { id: 'mainGas', target: '.cb-dev--mainGas > *' },
    { id: 'pipeLamps', target: '.cb-pipe-label' },
    { id: 'blower', target: '.cb-dev--blower > *' },
    { id: 'zones', target: '.cb-zone-title, .cb-val-row' },
    /* 위·아래 % 줄과 그 바깥 '버너 제어 순서' 칸 — 설명이 넷 다 말해서 넷 다 짚는다.
       위 줄과 아래 줄 사이에 존 그림이 있어 한 상자로 묶으면 그림 전체가 들어간다 — 따로 짚는다 */
    { id: 'per', target: '.cb-per, .cb-next', split: true },
    { id: 'zoneBurn', target: '.cb-zonebar .cb-onoff' },
    { id: 'zoneModal', target: '.cb-zonebar .cb-plate--btn' },
    // 개별연소 창 안 — 1ZONE 창을 열어 짚는다(버너 위 줄·아래 줄 / 존 PURGE 시작·정지 줄)
    { id: 'zmBurners', target: '.cb-zmodal-burners', opens: CB_ZONE_MODAL },
    { id: 'zmPurge', target: '.cb-zmodal-purgerow, .cb-zmodal-close', split: true, opens: CB_ZONE_MODAL },
    { id: 'stage', target: '.cb-stage' },
    { id: 'alarms', target: '.cb-alarm' },
    { id: 'alarmReset', target: '.cb-action--misfire, .cb-action--burner' },
    { id: 'purge', target: '.cb-action--purge' },
    { id: 'end' },
  ],
  /* 온도제어 — 7개 존 판이 모두 같은 구성이라 1ZONE 판(첫 판) 하나로 설명한다 */
  temp: [
    { id: 'intro' },
    { id: 'panel', target: '.tz-grid > .tz-panel:first-child' },
    { id: 'gauges', target: '.tz-grid > .tz-panel:first-child .tz-gauges' },
    { id: 'mode', target: '.tz-grid > .tz-panel:first-child .tz-mode-btn' },
    { id: 'manualMv', target: '.tz-grid > .tz-panel:first-child .tz-manual-mv' },
    { id: 'alarm', target: '.tz-grid > .tz-panel:first-child .tz-side-group:not(.tz-limit):not(.tz-pid)' },
    { id: 'pid', target: '.tz-grid > .tz-panel:first-child .tz-pid' },
    { id: 'limit', target: '.tz-grid > .tz-panel:first-child .tz-limit' },
    { id: 'end' },
  ],
  /* 자동승온 — 위 그림은 연소화면과 같은 무대(CombustionStage)라 연소화면과 같은 선택자로 짚는다 */
  autoHeat: [
    { id: 'intro' },
    { id: 'mainGas', target: '.cb-dev--mainGas > *' },
    { id: 'pipeLamps', target: '.cb-pipe-label' },
    { id: 'blower', target: '.cb-dev--blower > *' },
    { id: 'zones', target: '.cb-zone-title, .cb-val-row' },
    { id: 'per', target: '.cb-per, .cb-next', split: true },
    { id: 'stage', target: '.cb-stage' },
    // 1~3단계 줄의 머리 + 1~7존 온도 칸(오른쪽 시간 세 열은 다음 카드)
    { id: 'steps', target: '.auh-table tbody tr:not(:last-child) > :nth-child(-n+8)' },
    // 표 오른쪽 세 열(유지시간 설정·경과, 승온시간 설정) — 맨 아랫줄의 회색 빈칸은 빼고 짚는다
    { id: 'times', target: '.auh-table th:nth-last-child(-n+3), .auh-table td:nth-last-child(-n+3):not(.is-empty)' },
    // 승온 시작온도는 표 맨 아랫줄
    { id: 'startTemp', target: '.auh-table tbody tr:last-child' },
    { id: 'clock', target: '.auh-time' },
    { id: 'buttons', target: '.auh-btns' },
    { id: 'end' },
  ],
  atmosphere: [
    { id: 'intro' },
    /* 설비 상자 그림(.blowe / .gas — 블로워 상자 안 ON/OFF도 여기 들어간다)과,
       2026-11-18부터 솔밸브 아래로 옮긴 OPEN/CLOSE 칸을 짚는다.
       한 상자로 묶으면 배관 한가운데를 가로지른다 — 따로 짚는다 */
    {
      id: 'addition',
      target: '.blowe, .gas, .at-plate--blower + .at-openclose, .at-plate--gas + .at-openclose',
      split: true,
    },
    /* 압력 램프 둘(위·아래)은 한 상자로 묶으면 그 사이의 가스 OPEN 버튼까지 덮는다 — 따로 짚는다 */
    { id: 'pipeLamps', target: '.at-pipe-label', split: true },
    // 컨트롤 모터 % — 위(공기)·아래(가스) 사이에 다른 부품이 있어 모터 그림과 % 칸을 줄마다 따로 짚는다
    { id: 'motorPct', target: '.blowe-motor, .gas-motor, .at-motor-pct', split: true },
    // 그림 속 부속 — 블로워·압력 조절밸브·솔레노이드 밸브·컨트롤 밸브·경광등. 흩어져 있어 따로 짚는다
    {
      id: 'fittings',
      target: '.motor-1, .blowe-pre, .blowe-sol, .gas-pre, .gas-sol, .valve-1, .alarm-1, .alarm-2',
      split: true,
    },
    { id: 'valveValues', target: '.at-valve-boxes > .at-box:first-child' },
    { id: 'pid', target: '.at-valve-boxes > .at-box:last-child' },
    { id: 'refTemp', target: '.at-reftemp' },
    // 자동/수동 버튼과 MANUAL MV는 한 상자(.at-foot)의 왼쪽·오른쪽이다(2026-12-07) — 단계는 따로 짚는다
    { id: 'mode', target: '.at-mode-btn' },
    { id: 'manualMv', target: '.at-manual' },
    { id: 'cond', target: '.at-cond' },
    /* 발생기와 질소발생기는 이름판 모양(.at-plate--gen)이 같아서 at-dev--<key>로 가른다 */
    // 발생기도 질소발생기처럼 왼쪽 볼밸브(valve-2)를 이름판과 한 상자로 짚는다
    { id: 'gen', target: '.valve-2, .at-dev--gen, .at-gen-vals' },   // 2026-12-28 상자 안 값 네 줄도 같이
    // 질소발생기 — 왼쪽에 붙은 압력 스위치·솔밸브(n2-pre / n2-sol)를 이름판과 한 상자로 짚는다
    { id: 'n2gen', target: '.n2-pre, .n2-sol, .at-dev--gen2' },
    { id: 'o2', target: '.at-o2' },
    { id: 'end' },
  ],
  trend: [
    { id: 'intro' },
    { id: 'period', target: '.tr-filter' },
    { id: 'quick', target: '.tr-quick' },
    { id: 'follow', target: '.tr-follow' },
    { id: 'memo', target: '.tr-memo' },
    { id: 'export', target: '.tr-export' },
    { id: 'chart', target: '.tr-chart' },
    /* 오른쪽 판은 한 줄에 이름·스위치·값·범위가 있다. 값 칸과 범위는 위아래로 붙어 있어
       한 상자로 묶으면 서로를 덮는다 — 그 둘은 줄마다 따로 짚는다 */
    { id: 'values', target: '.tr-vbox', split: true },
    { id: 'toggle', target: '.tr-toggle' },
    { id: 'toggleAll', target: '.tr-vall' },
    { id: 'focus', target: '.tr-vlabel' },
    { id: 'range', target: '.tr-vrange', split: true },
    { id: 'end' },
  ],
  alarm: [
    { id: 'intro' },
    { id: 'pager', target: '.al-pager' },
    // 발생한 칸은 경보일 때만 빨갛다 — 발생한 칸이 없으면 이 장에서만 앞 세 칸을 예시로 켠다(AlarmPage.css)
    {
      id: 'cells',
      target: '.al-grid',
      preview: 'al-on',
      previewShown: '.al-grid:not(:has(.al-cell.on)) > .al-cell:not(.is-empty)',
    },
    { id: 'count', target: '.al-count' },
    // 머리줄 제목 칸 오른쪽(ScadaLayout) — 현재경보·경보이력도 같은 자리를 짚는다
    { id: 'actions', target: '.hmi-alarm-sw.is-header' },
    { id: 'open', target: '.al-grid > .al-cell:first-child' },
    // 설명·파일 창 안 — 첫 칸의 창을 열어 짚는다. 창 안 section은 설명·사진·PDF 순이다
    { id: 'desc', target: '.ad-body > section.ad-sec:nth-of-type(1)', opens: AL_DETAIL },
    {
      id: 'files',
      target: '.ad-body > section.ad-sec:nth-of-type(2), .ad-body > section.ad-sec:nth-of-type(3)',
      opens: AL_DETAIL,
    },
    { id: 'end' },
  ],
  alarmNow: [
    { id: 'intro' },
    { id: 'hist', target: '.an-hist .ah-table' },
    // 켜진 램프가 없으면 판이 비어 있다 — 그때만 이 장에서 예시 세 칸을 띄운다(AlarmNowPage.css)
    { id: 'lamps', target: '.an-lamp', preview: 'an-lamp', previewShown: '.an-lamps--sample .an-lamp-cell' },
    { id: 'counts', target: '.an-head .al-count', split: true },
    { id: 'actions', target: '.hmi-alarm-sw.is-header' },
    { id: 'end' },
  ],
  alarmHistory: [
    { id: 'intro' },
    // 기간 칸과 조회 버튼만 — 같은 줄 끝의 엑셀 버튼은 따로 짚는다
    { id: 'period', target: '.ah-filter .ah-label, .ah-filter .react-datepicker-wrapper, .ah-filter .ah-btn:not(.is-excel)' },
    { id: 'count', target: '.ah-count' },
    { id: 'filter', target: '.ah-table .tabulator-header-filter', split: true },
    { id: 'table', target: '.ah-table' },
    { id: 'excel', target: '.ah-btn.is-excel' },
    { id: 'actions', target: '.hmi-alarm-sw.is-header' },
    { id: 'end' },
  ],
  // 로그 — 툴바·표가 경보이력과 같은 틀(ah-* 클래스)이라 짚는 곳도 같다
  log: [
    { id: 'intro' },
    { id: 'period', target: '.ah-filter .ah-label, .ah-filter .react-datepicker-wrapper, .ah-filter .ah-btn:not(.is-excel)' },
    { id: 'count', target: '.ah-count' },
    { id: 'filter', target: '.ah-table .tabulator-header-filter', split: true },
    { id: 'table', target: '.ah-table' },
    { id: 'excel', target: '.ah-btn.is-excel' },
    { id: 'end' },
  ],
  /* 엔지니어링 — 구동부 자동운전 TIME 판(구동화면에서 옮겨 옴)과 조작 설정 판을 설명한다.
     구동부·분위기제어 설정 판은 항목이 아직 바뀔 수 있어서, 정해지면 단계를 더한다. */
  engineering: [
    { id: 'intro', target: '.eng-tabs' },
    // 버너제어 탭을 보던 중에 열어도 기본 설정 탭으로 넘겨서 짚는다(탭은 div라 조회 권한도 넘어간다)
    { id: 'autoTime', target: '.eng-section--autoTime', opens: ENG_BASIC_TAB },
    // 분위기제어 판 아래 절반(소제목 + 지연시간 둘 + 무화염 모드 선택)
    { id: 'burner', target: '.eng-section--atmosphere .is-burner', opens: ENG_BASIC_TAB },
    { id: 'operation', target: '.eng-section--operation', opens: ENG_BASIC_TAB },
    { id: 'hold', target: '.eng-rows--operation > .eng-row:nth-child(1)', opens: ENG_BASIC_TAB },
    { id: 'session', target: '.eng-rows--operation > .eng-row:nth-child(2)', opens: ENG_BASIC_TAB },
    // 버너제어 5~7존 탭의 넷째 칸 — 탭을 넘겨 짚고, 다음 단계로 가면 기본 설정 탭으로 돌아온다
    { id: 'speedRatio', target: '.eng-speed-panel', opens: ENG_BURNER_B_TAB },
    { id: 'end' },
  ],
};

export default GUIDE_STEPS;

/** 이 화면에 설명서가 있는지 — 헤더의 ? 버튼을 그릴지 정한다 */
export const hasGuide = (screenKey) => Boolean(GUIDE_STEPS[screenKey]?.length);
