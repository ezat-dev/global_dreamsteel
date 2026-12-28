/* ===========================================================================
   분위기제어 작화(AtmosphereOverview) 위 배관 부속이 보는 태그.

   구동화면의 driveArtTags.js, 연소화면의 combustionArtTags.js와 같은 이유로 따로 둔다 —
   그림(툴팁)과 화면(색)이 같은 태그 이름을 봐야 하는데, AtmospherePage가
   AtmosphereOverview를 import 하므로 반대 방향으로는 가져올 수 없다.

   값 규칙: 1이면 초록, 0이거나 못 읽으면 회색.
   연소화면 부속(0이면 빨강)과 다르다 — 화면마다 사용자가 정한 대로다.

   이름의 add_ 는 폴더 10의 기존 태그(add_gas_open_cmd, add_air_open_cmd)와 맞춘 것이다.
   화면에 적힌 글자는 'ADDITION'이지만 태그 쪽은 add_로 통일한다.

   주소는 아직 임시(M300)다. 실주소를 알게 되면 DB의 address만 UPDATE 하면 되고
   이 파일은 손대지 않아도 된다 — 이름으로 읽기 때문이다.

   툴팁의 부속 이름과 값 규칙 문구는 사전(i18n/{ko,en}/atmosphere.json)의 art.<태그>·rule.*에 있다.
   =========================================================================== */

import i18n from '../../i18n';
import { TAG_OFF } from '../../api/scada/foldertagApi';

const nameOf = (tag) => i18n.t(`atmosphere:art.${tag}`);

/* 키는 작화 클래스 이름 그대로다 — 클래스(on-<키> / off-<키>)와 짝이 눈으로 맞춰진다.
   앞 다섯은 왼쪽 위 배관, 뒤 둘은 질소발생기 왼쪽에 있다.
     motor-1    x 202 y  43  ADDITION BLOWER 블로워
     blowe-pre  x 327 y  14  공기 압력 조절밸브
     blowe-sol  x 455 y   0  공기 솔레노이드 밸브
     gas-pre    x 227 y 183  가스 압력 조절밸브
     gas-sol    x 373 y 172  가스 솔레노이드 밸브
     n2-pre     x1487 y 315  질소발생기 압력 스위치     (2026-11-26, 2026-12-28 솔밸브와 자리 바꿈 — 상자 옆)
     n2-sol     x1360 y 339  질소발생기 솔레노이드 밸브 (2026-11-26, 2026-12-28 압력 스위치와 자리 바꿈 — 세로관 쪽)
   (압력·솔 그림은 원본 작화와 맞바꿔 그렸다 — 키와 태그는 자리를 따라가므로 그대로다)

   zeroRed — 0일 때 회색이 아니라 빨강이다(못 읽을 때만 회색). 질소발생기 둘만 그렇다
   (2026-11-26 사용자 지정).

   offRed — 0이거나 못 읽으면 빨강이다(연소화면 위 부속과 같은 규칙, 2026-11-27 사용자 지정).
   왼쪽 위 압력·솔 넷과 블로워(motor-1, 2026-11-30 사용자 지정)가 그렇다.

   greenWhen: TAG_OFF — 초록이 되는 값이 0이다(없으면 1). 압력 스위치 셋(blowe-pre, gas-pre,
   n2-pre)이 그렇다(2026-12-07 사용자 지정, 로직 반전). 이때 위 두 규칙의 '0'은 '1'로 바뀐다:
     blowe-pre / gas-pre  0 → 초록, 1이거나 못 읽으면 빨강
     n2-pre               0 → 초록, 1 → 빨강, 못 읽으면 회색
   솔레노이드 밸브 쪽 압력 램프(AtmospherePage의 PIPE_LABELS)도 같은 날 같이 뒤집었다. */
export const FITTING_TAGS = {
  'motor-1': { tag: 'add_blowe_motor_lamp', offRed: true },
  'blowe-pre': { tag: 'add_blowe_valve_lamp', offRed: true, greenWhen: TAG_OFF },
  'blowe-sol': { tag: 'add_blowe_sol_valve_lamp', offRed: true },
  'gas-pre': { tag: 'add_gas_valve_lamp', offRed: true, greenWhen: TAG_OFF },
  'gas-sol': { tag: 'add_gas_sol_valve_lamp', offRed: true },
  'n2-pre': { tag: 'n2_gen_pressure_switch_lamp', zeroRed: true, greenWhen: TAG_OFF },
  'n2-sol': { tag: 'n2_gen_sol_valve_lamp', zeroRed: true },
};

/* 그림 위에 마우스를 올렸을 때 뜨는 글. 화면의 다른 title들과 같은 꼴이다.
   0이 초록인 부속은 규칙 이름 끝에 Inv가 붙은 문구를 쓴다. */
export const fittingTitle = (cls) => {
  const { tag, zeroRed, offRed, greenWhen } = FITTING_TAGS[cls];
  const rule = (offRed ? 'fittingOffRed' : (zeroRed ? 'fittingRed' : 'fitting'))
    + (greenWhen === TAG_OFF ? 'Inv' : '');
  return `${nameOf(tag)} / ${tag} — ${i18n.t(`atmosphere:rule.${rule}`)}`;
};

/* 발생기·질소발생기 위 경광등 — 둘 다 같은 규칙이고 태그만 따로다.
     alarm-1  x 1565~1605 / y  36~80   발생기 경광등
     alarm-2  x 1565~1605 / y 276~320  질소발생기 경광등(2026-11-24 사용자 지정, 주소는 임시 M300)
   위 다섯과 규칙이 반대다 — 0이 정상(초록)이고 1이 이상(빨강)이다.
   그림이 원래 빨간 경광등이라 1일 때는 아무것도 걸지 않는다.
   태그를 나눠 둔 것은 현장에서 DB address만 바꾸면 되게 하려는 것이다. */
export const BEACONS = [
  { cls: 'alarm-1', tag: 'generator_lamp' },   // 발생기 경광등
  { cls: 'alarm-2', tag: 'n2_gen_lamp' },      // 질소발생기 경광등
];

export const beaconTitle = (cls) => {
  const { tag } = BEACONS.find((b) => b.cls === cls);
  return `${nameOf(tag)} / ${tag} — ${i18n.t('atmosphere:rule.beacon')}`;
};

/* 무대에 붙는 클래스 — 0이면 초록, 못 읽으면 회색. AtmospherePage.css의 선택자와 짝이다. */
export const beaconGreenClass = (cls) => `beacon-green-${cls}`;
export const beaconGrayClass = (cls) => `beacon-gray-${cls}`;

/* 주배관 위 컨트롤 밸브(작화 valve-1, x 686~736 / y 118~161 — 2026-11-30 +60 옮김).
   디스크가 도는 그림(at-valve-spin.svg)과 멈춘 그림(at-valve.svg) 두 벌이 있어서
   값에 따라 파일을 바꿔 끼운다 — 회전이 SVG 안의 <animateTransform>이라 <img>로
   띄운 바깥에서는 멈출 수 없다(구동화면 롤러·팬과 같은 사정).

   색은 건드리지 않는다. 도느냐 마느냐만 보여 준다. */
export const ROTATE_VALVE = {
  cls: 'valve-1',
  tag: 'atmosphere_rotate_valve_lamp',   // ADDITION 컨트롤 밸브
};

export const rotateValveTitle = () =>
  `${nameOf(ROTATE_VALVE.tag)} / ${ROTATE_VALVE.tag} — ${i18n.t('atmosphere:rule.valve')}`;

/* 발생기 왼쪽 볼밸브(작화 valve-2) — 2026-11-24 사용자 지정.
   위 부속들과 0일 때가 다르다 — 회색으로 죽이지 않고 그림 원래 색 그대로 둔다.
   그래서 1일 때만 무대에 on-valve-2 클래스가 붙고, 꺼짐 클래스는 없다.
   주소는 아직 임시(M300)다 — 현장에서 DB address만 고치면 된다.
   (질소발생기 쪽 짝 볼밸브 valve-3 / n2_gen_valve_lamp는 2026-11-26 사용자 요청으로 그림째 지웠다.
   규칙 이름 rule.n2Valve는 그때 이름 그대로 남아 있다.) */
export const GEN_VALVE = { cls: 'valve-2', tag: 'generator_valve_lamp' };

export const genValveTitle = () =>
  `${nameOf(GEN_VALVE.tag)} / ${GEN_VALVE.tag} — ${i18n.t('atmosphere:rule.n2Valve')}`;

/* 무대에 붙는 클래스. AtmospherePage.css의 선택자와 짝이 맞아야 한다.
   초록·회색 둘 다 클래스를 붙인다 — 둘 다 filter를 걸어야 해서, 한쪽만 붙이고
   나머지를 '규칙 없음'으로 두면 0일 때 가스 밸브의 주황이 그대로 남는다. */
export const fittingOnClass = (cls) => `on-${cls}`;
export const fittingOffClass = (cls) => `off-${cls}`;
/* 빨강(#at-red) 클래스 — zeroRed 부속은 0일 때(못 읽으면 off- 회색), offRed 부속은 0이거나 못 읽을 때 붙는다. */
export const fittingAlarmClass = (cls) => `alarm-${cls}`;
