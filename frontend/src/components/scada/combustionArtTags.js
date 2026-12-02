/* ===========================================================================
   연소화면 작화(CombustionOverview) 위 배관 부속이 보는 태그.

   구동화면의 driveArtTags.js와 같은 이유로 따로 둔다 — 그림(툴팁)과 화면(색)이 같은
   태그 이름을 봐야 하는데, CombustionPage가 CombustionOverview를 import 하므로
   반대 방향으로는 가져올 수 없다.

   값 규칙: 1이면 초록, 0이거나 못 읽으면 빨강(2026-11-27부터 — 그 전엔 1이면 작화 그대로의 제 색).
   구동화면 모터(회색)와 다르다 — 이쪽은 '지금 닫혀 있다/멈춰 있다'를 눈에 띄게
   알리는 자리라 빨강으로 정했다.

   주소는 아직 임시(M300)다. 실주소를 알게 되면 DB의 address만 UPDATE 하면 되고
   이 파일은 손대지 않아도 된다 — 이름으로 읽기 때문이다.

   툴팁의 부속 이름과 값 규칙 문구는 사전(i18n/{ko,en}/combustion.json)의 art.<태그>·rule.*에 있다.
   =========================================================================== */

import i18n from '../../i18n';

/* 키는 작화 클래스 이름 그대로다 — 빨강 클래스(red-<키>)와 짝이 눈으로 맞춰진다.
   넷 다 작화 위쪽 배관에 있고, 앞 둘이 MAIN GAS 쪽, 뒤 둘이 연소 BLOWER 쪽이다.
     gas-pre     x 264 y  0  MAIN GAS 압력 조절밸브(압력 1)
     gas-pre2    x 380 y  0  MAIN GAS 압력 2 (2026-11-27 추가 — 새 태그, 임시 M300)
     gas-pre3    x 456 y  0  MAIN GAS 압력 3 (2026-11-27 추가 — 새 태그, 임시 M300)
     gas-sol     x 514 y  2  MAIN GAS 솔레노이드 밸브
     (압력 1과 2 사이의 가스 거버너 gas-gov는 태그가 없다 — 그림만 있다)
     blower-pre  x 917 y  9  연소 BLOWER 압력 조절밸브
     blower-pump x1001 y 26  연소 BLOWER 송풍기
   (2026-11 압력·솔 그림을 모양에 맞게 바꿔 끼웠다 — combustionOverview.css의 .gas-pre 주석.
    키와 태그는 자리를 따라가므로 그대로다)

   zeroGreen — 규칙이 반대다: 0이면 초록, 1이거나 못 읽으면 빨강(2026-11-30 사용자 지정).
   압력스위치 넷(gas-pre / gas-pre2 / gas-pre3 / blower-pre)만 그렇다. */
export const FITTING_TAGS = {
  'gas-pre': { tag: 'main_gas_valve_lamp', zeroGreen: true },
  'gas-pre2': { tag: 'main_gas_valve2_lamp', zeroGreen: true },
  'gas-pre3': { tag: 'main_gas_valve3_lamp', zeroGreen: true },
  'gas-sol': { tag: 'main_gas_sol_valve_lamp' },
  'blower-pre': { tag: 'combustion_blower_valve_lamp', zeroGreen: true },
  'blower-pump': { tag: 'combustion_blower_motor_lamp' },
};

/* 그림 위에 마우스를 올렸을 때 뜨는 글. 화면의 다른 title들과 같은 꼴이다. */
export const fittingTitle = (cls) => {
  const { tag, zeroGreen } = FITTING_TAGS[cls];
  const rule = zeroGreen ? 'fittingZeroGreen' : 'fitting';
  return `${i18n.t(`combustion:art.${tag}`)} / ${tag} — ${i18n.t(`combustion:rule.${rule}`)}`;
};

/* 빨강으로 만들 때 무대에 붙는 클래스. CombustionPage.css의 선택자와 짝이 맞아야 한다. */
export const fittingRedClass = (cls) => `red-${cls}`;

/* ---------------------------------------------------------------------------
   버너 자리와 태그 번호 — 둘을 따로 둔다.

   화면 배치(ZONE_TOP / ZONE_BOTTOM): 1~3·7존은 위 4, 아래 4. 4~6존은 위 3, 아래 4.
   (2026-11-26에 4~6존을 위 4 / 아래 3으로 바꿨다가 2026-12-02 사용자 정정으로 위 3 / 아래 4로 되돌렸다.)

   PLC 목록은 '존-버너'로 적는다(No.1 Zone Burner 1-5). 존 안의 버너 번호는 아래 줄 오른쪽부터
   1번이고 위 줄 오른쪽부터 이어진다(2026-12-02 사용자 지정 — 그 전에는 위 줄 왼쪽부터였다).
   개별연소 창(ZoneBurnerModal)·엔지니어링 배치도(BurnerZonePanel)도 같은 규칙이다.
   그래서 1존은 아래 1-1~1-4, 위 1-5~1-8이고, 4존은 아래 4-1~4-4, 위 4-5~4-7이다.
   칸 안 자리 → 번호는 아래 topNoAt / botNoAt 한 곳에서만 정한다.

   태그 번호(combustion_fire38_lamp의 38 등)는 옛 배치(4~6존 위 3개)일 때 화면 왼쪽부터
   센 1~53이다(위 줄 1~25, 아래 줄 26~53). DB의 주소·설명이 이 이름에 '존-버너'로 붙어 있다(38 = 4-4).
   태그와 '존-버너'의 짝(burnerOf / tagNoOf)은 PLC 주소가 정한 것이라 그대로 두고,
   그림 자리 → '존-버너'(topNoAt / botNoAt) → 태그(tagNoOf) 순으로 찾는다.
   그래서 태그 이름의 번호와 화면 위치는 서로 어긋나 보인다 — 정상이다.
   번호를 다시 매기면 주소 UPDATE가 필요하고 로그 이력이 섞인다 — 사용자 결정으로 이름 유지.
   ------------------------------------------------------------------------- */

/* 존별 위·아래 줄 버너 수 — 화면 그림 그대로다.
   (CombustionPage의 버너 번호표, 엔지니어링 순서 그림, 개별연소 창도 이 둘을 쓴다.) */
export const ZONE_TOP = [4, 4, 4, 3, 3, 3, 4];
export const ZONE_BOTTOM = [4, 4, 4, 4, 4, 4, 4];

/* 태그 번호를 매길 때의 옛 배치 — 태그 이름이 바뀌지 않는 한 고치지 않는다. */
const TAG_TOP = [4, 4, 4, 3, 3, 3, 4];
const TAG_TOP_TOTAL = 25;
const TAG_BOTTOM_EACH = 4;

const range = (n) => Array.from({ length: n }, (_, i) => i + 1);
/** 앞 n개의 합. 예: sumFirst(ZONE_TOP, 2) → 1·2존 위 줄 버너 수 */
const sumFirst = (arr, n) => arr.slice(0, n).reduce((a, b) => a + b, 0);

/** 태그 번호 → { zone, no }. 예: 1 → 1존 1번, 26 → 1존 5번, 38 → 4존 4번, 53 → 7존 8번 */
export const burnerOf = (n) => {
  if (n <= TAG_TOP_TOTAL) {
    let left = n;
    for (let z = 0; z < TAG_TOP.length; z++) {
      if (left <= TAG_TOP[z]) return { zone: z + 1, no: left };
      left -= TAG_TOP[z];
    }
  }
  const i = n - TAG_TOP_TOTAL - 1;             // 옛 아래 줄 0부터
  const zone = Math.floor(i / TAG_BOTTOM_EACH) + 1;
  return { zone, no: TAG_TOP[zone - 1] + (i % TAG_BOTTOM_EACH) + 1 };
};

/** { zone, no } → 태그 번호. burnerOf의 반대다. 예: (4, 4) → 38, (4, 5) → 39 */
const tagNoOf = (zone, no) => {
  const top = TAG_TOP[zone - 1];
  return no <= top
    ? sumFirst(TAG_TOP, zone - 1) + no
    : TAG_TOP_TOTAL + (zone - 1) * TAG_BOTTOM_EACH + (no - top);
};

/* 화면 자리 ↔ 존 번호(2026-12-02 좌우 반전) — 현장은 오른쪽이 1존, 왼쪽이 7존이다.
   자리 p는 화면 왼쪽부터 1~7번째 칸이고, 그 칸의 존은 8-p다(거꾸로도 같은 식).
   작화 클래스의 번호(for-N-*, zon-seg 자리, 불꽃 순서)는 자리 기준 그대로 두고, 존 번호만 이 식으로 바꾼다. */
export const zoneAtPos = (p) => 8 - p;

/* 칸 안 자리 → 존 안 버너 번호(2026-12-02 사용자 지정): 아래 줄 오른쪽부터 1번, 위 줄 오른쪽부터 이어서.
   k / j는 그 줄의 화면 왼쪽부터 1, 2, …번째다. 예: 1존(아래 4·위 4) — 아래 왼쪽 끝 4, 오른쪽 끝 1,
   위 왼쪽 끝 8, 오른쪽 끝 5. 4존(아래 4·위 3) — 위 왼쪽 끝 7, 오른쪽 끝 5.
   연소화면 번호표·태그 짝·엔지니어링 배치도가 모두 이 둘을 쓴다. */
export const topNoAt = (zone, k) => ZONE_BOTTOM[zone - 1] + ZONE_TOP[zone - 1] + 1 - k;
export const botNoAt = (zone, j) => ZONE_BOTTOM[zone - 1] + 1 - j;

/** 툴팁에 붙는 '1존 버너 1-5' */
const burnerLabel = (n) => {
  const { zone, no } = burnerOf(n);
  return i18n.t('combustion:art.burner', { zone, no });
};

/* ---------------------------------------------------------------------------
   불꽃 뒤의 번개(점화 표시) 53개 — PLC의 점화 트랜스 출력(Y0E0~, Ignition Tr. On).

   위 부속들과 값 규칙이 다르다 — 이쪽은 1이면 보이고 0이거나 못 읽으면 숨긴다.
   빨강으로 두지 않는 이유는 번개가 '있다/없다'를 알리는 표시라서다. 꺼진 것을
   빨갛게 두면 점화 이상으로 읽힌다.

   작화 클래스 번호는 그림 자리 순서다. 위쪽 줄(for-thun-1~25)은 화면 왼→오로 칸마다 4개
   (4~6존 칸은 3개), 아래쪽 줄(rev-thun-1~28)은 칸마다 4개이고 rotate(-180deg) 탓에 작화 번호가
   오→왼이다 — rev-thun-1이 화면 맨 오른쪽(1존 아래 끝), rev-thun-28이 맨 왼쪽(7존 아래 첫째)이다.
   칸의 존은 zoneAtPos(자리)다 — 화면 오른쪽이 1존(2026-12-02 좌우 반전).
   태그 번호는 자리 → '존-버너'(topNoAt / botNoAt) → tagNoOf로 정한다(위 '버너 자리와 태그 번호' 참고).
   예: rev-thun-1(1존 아래 오른쪽 끝, 1-1) → 1, rev-thun-16(4존 아래 왼쪽 끝, 4-4) → 38,
       for-thun-25(1존 위 오른쪽 끝, 1-5) → 26, for-thun-11(4존 위 왼쪽 끝, 4-7) → 41.

   주소는 DB(sql/combustion_real_tags.sql)에 있다. 바뀌면 address만 UPDATE 하면 되고
   이 파일은 손대지 않는다.
   ------------------------------------------------------------------------- */

const BOTTOM_TOTAL = sumFirst(ZONE_BOTTOM, ZONE_BOTTOM.length);   // 28

/* 자리(화면 왼쪽부터)별 버너 수 — 존별 수(ZONE_TOP/ZONE_BOTTOM)를 화면 순서로 늘어놓은 것.
   위 줄은 [4, 3, 3, 3, 4, 4, 4]다(4~6존이 왼쪽에서 2~4번째 칸). 아래 줄은 전부 4개. */
const POS_TOP = range(7).map((p) => ZONE_TOP[zoneAtPos(p) - 1]);
const POS_BOTTOM = range(7).map((p) => ZONE_BOTTOM[zoneAtPos(p) - 1]);

/* 작화 클래스 → 태그 번호. 위 25개 + 아래 28개.
   p: 화면 자리(왼쪽부터), k / j: 그 칸 안의 화면 왼쪽부터 순서. */
export const THUNDER_TAGS = Object.fromEntries([
  ...POS_TOP.flatMap((cnt, i) => range(cnt).map((k) => {
    const zone = zoneAtPos(i + 1);
    return [`for-thun-${sumFirst(POS_TOP, i) + k}`, tagNoOf(zone, topNoAt(zone, k))];
  })),
  ...POS_BOTTOM.flatMap((cnt, i) => range(cnt).map((j) => {
    const zone = zoneAtPos(i + 1);
    return [
      `rev-thun-${BOTTOM_TOTAL + 1 - (sumFirst(POS_BOTTOM, i) + j)}`,
      tagNoOf(zone, botNoAt(zone, j)),
    ];
  })),
]);

/** 작화 클래스 → 태그 이름. 예: 'for-thun-1' → 'combustion_thunder1_lamp' */
export const thunderTag = (cls) => `combustion_thunder${THUNDER_TAGS[cls]}_lamp`;

/** 그림 위에 뜨는 글. 위 부속들과 같은 꼴이되 값 규칙만 다르다. */
export const thunderTitle = (cls) =>
  `${i18n.t('combustion:art.thunder', { n: THUNDER_TAGS[cls] })} (${burnerLabel(THUNDER_TAGS[cls])}) / ${thunderTag(cls)} — ${i18n.t('combustion:rule.thunder')}`;

/* 숨길 때 무대에 붙는 클래스. combustionOverview.css의 선택자와 짝이 맞아야 한다. */
export const thunderHideClass = (cls) => `hide-${cls}`;

/* ---------------------------------------------------------------------------
   존 불꽃 53개 — PLC의 화염 감지 입력(X040~, Flame Detection).
   번개와 같은 규칙이다: 1이면 보이고 0이거나 못 읽으면 숨긴다.

   불꽃과 번개는 같은 버너 자리에 한 쌍씩 있어서 번호도 번개와 똑같이 짝짓는다
   (for-fire-N ↔ for-thun-N, rev-fire-N ↔ rev-thun-N — 아래 줄이 오→왼인 것도 같다).
   그래서 표를 따로 적지 않고 번개 표에서 이름만 바꿔 만든다.
   ------------------------------------------------------------------------- */

/* 작화 클래스 → 태그 번호. 예: 'rev-fire-1' → 1(1-1), 'for-fire-25' → 26(1-5) */
export const FIRE_TAGS = Object.fromEntries(
  Object.entries(THUNDER_TAGS).map(([cls, n]) => [cls.replace('-thun-', '-fire-'), n]),
);

/** 작화 클래스 → 태그 이름. 예: 'for-fire-1' → 'combustion_fire1_lamp' */
export const fireTag = (cls) => `combustion_fire${FIRE_TAGS[cls]}_lamp`;

/** 그림 위에 뜨는 글(태그 매핑한 그림에는 툴팁을 단다) */
export const fireTitle = (cls) =>
  `${i18n.t('combustion:art.fire', { n: FIRE_TAGS[cls] })} (${burnerLabel(FIRE_TAGS[cls])}) / ${fireTag(cls)} — ${i18n.t('combustion:rule.thunder')}`;

/* 숨길 때 무대에 붙는 클래스. combustionOverview.css의 선택자와 짝이 맞아야 한다. */
export const fireHideClass = (cls) => `hide-${cls}`;

/* ---------------------------------------------------------------------------
   버너마다 붙은 밸브 두 개 — 노란 가스 밸브(zone-valve.svg, 작화 클래스에 is-outer)와
   흰 공기 밸브(zone-valve-air.svg). PLC의 Gas V/V Open(Y120~) / Air V/V Open(Y160~).
   값 규칙: 1이면 초록, 0이거나 못 읽으면 빨강(위 배관 부속과 같은 '못 읽으면 빨강').

   작화 클래스는 칸·자리 번호다(for-<칸>-zone-valve-<자리>, rev-<작화 칸>-zone-valve-<자리>).
   위 줄 for-N은 화면 왼쪽부터 N번째 칸 = zoneAtPos(N)존이고, 자리도 왼→오다.
   아래 줄은 rotate(-180deg) 탓에 두 번 뒤집혀 있다 —
     · 작화의 rev-1이 화면 오른쪽 끝이고 rev-7이 왼쪽 끝이다. 화면 오른쪽이 1존이라(2026-12-02)
       rev-R은 곧 R존 아래 줄이다.
     · 한 칸 안에서도 자리 1이 오른쪽 끝이다(4개면 4, 3개면 3이 왼쪽 끝).
   그래서 rev-R-zone-valve-K는 R존 아래 줄의 왼쪽에서 (개수+1-K)번째다.
   태그 번호는 번개와 같이 '존-버너' → tagNoOf로 정한다.
   ------------------------------------------------------------------------- */

/* 작화 클래스 → 태그 번호(1~53). 가스·공기 밸브가 같은 클래스를 나눠 쓴다(is-outer로 갈린다). */
export const VALVE_TAGS = Object.fromEntries([
  ...range(7).flatMap((p) => {
    const zone = zoneAtPos(p);
    return range(ZONE_TOP[zone - 1]).map((k) => [`for-${p}-zone-valve-${k}`, tagNoOf(zone, topNoAt(zone, k))]);
  }),
  ...range(7).flatMap((r) => {
    const zone = r;   // rev-R은 화면 자리 8-R = R존(위 주석)
    const cnt = ZONE_BOTTOM[zone - 1];
    // 자리 K는 왼쪽에서 (cnt+1-K)번째 — 오른쪽 끝(K=1)이 그 존 1번이다
    return range(cnt).map((k) => [
      `rev-${r}-zone-valve-${k}`,
      tagNoOf(zone, botNoAt(zone, cnt + 1 - k)),
    ]);
  }),
]);

/** 작화 클래스 → 태그 이름. kind는 'gas' | 'air'. 예: ('for-1-zone-valve-1', 'gas') → 'combustion_gas_valve1_lamp' */
export const valveTag = (cls, kind) => `combustion_${kind}_valve${VALVE_TAGS[cls]}_lamp`;

/** 그림 위에 뜨는 글 */
export const valveTitle = (cls, kind) =>
  `${i18n.t(`combustion:art.${kind}Valve`, { n: VALVE_TAGS[cls] })} (${burnerLabel(VALVE_TAGS[cls])}) / ${valveTag(cls, kind)} — ${i18n.t('combustion:rule.valve')}`;

/* 열렸을 때(1) 무대에 붙는 클래스. CombustionPage.css의 선택자와 짝이 맞아야 한다.
   거꾸로(닫힘에 클래스) 두지 않는 이유 — 기본이 빨강이어야 값을 못 받은 첫 화면도 빨강이다. */
export const valveOnClass = (cls, kind) => `${kind}-on-${cls}`;

/* ---------------------------------------------------------------------------
   존 배경 — 로 안쪽 면(zon-box-2)을 존별로 나눈 7칸(CombustionOverview의 ZONE_SEGS, .zon-seg-N).
   구동화면 MAIN 존 구획과 같은 태그·같은 규칙이다(main_zone1~7_lamp, 1이면 주황,
   0이거나 못 읽으면 작화 그대로). 2026-11-18 사용자 지정 — 버너 뒤 작은 판(*-zone-box)이 아니라
   존 전체 바탕이다. 태그는 구동화면 폴더(9)와 별개로 이 화면 폴더(7)에도 같은 이름·주소로 있어야 한다.
   ------------------------------------------------------------------------- */
export const ZONE_HOT_TAGS = Object.fromEntries(
  range(7).map((n) => [n, `main_zone${n}_lamp`]),
);

/** 판 위에 뜨는 글 — 이름은 구동화면 사전(drive:art.*)을 그대로 쓴다 */
export const zoneBoxTitle = (n) => {
  const tag = ZONE_HOT_TAGS[n];
  return `${i18n.t(`drive:art.${tag}`)} / ${tag} — ${i18n.t('combustion:rule.zone')}`;
};

/* 1일 때 무대에 붙는 클래스. CombustionPage.css의 선택자와 짝이 맞아야 한다. */
export const zoneHotClass = (n) => `hot-zone-${n}`;
