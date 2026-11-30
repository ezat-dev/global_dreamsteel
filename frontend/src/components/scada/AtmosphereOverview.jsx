import { memo } from 'react';
import {
  beaconTitle, fittingTitle, genValveTitle, rotateValveTitle,
} from './atmosphereArtTags';

/* ===========================================================================
   분위기제어 설비 그림 — 작화 도구가 뽑아준 index.html을 그대로 옮긴 것.

   클래스 이름은 작화 style.css(= pages/scada/atmosphereOverview.css)와 1:1로 묶여
   있어서 하나도 바꾸면 안 된다. 원본과 줄 단위로 대조할 수 있게 순서·이름을 그대로
   두었고, 바꾼 것은 세 가지다.
     - class=      → className=      (JSX 문법)
     - src="A.png" → src="/scada/atmosphere/A.png"  (public 폴더로 옮겨서 경로가 생김)
     - 기기 10개(왼쪽 위 5개, 컨트롤 밸브, 볼밸브, 경광등, 아래 화살표 2개)의 src를 at-*.svg 로 교체

   마지막 것만 설명이 필요하다. 이 5개는 원본이 68~79px이라 흐리지는 않았다. 바꾼 이유는
   색이 너무 옅어 밝은 배경에서 묻혔기 때문이다 — 특히 블로워는 거의 흰색이라 형체가
   안 보였다. 실루엣은 원본 그대로 두고 테두리와 음영만 넣었다.

   5자리에 기기는 3종이다. 가스 배관은 주황, 공기 배관은 은색으로 같은 기기가 두 벌씩
   있어서, 도형은 같고 색만 다른 파일로 나눴다 — 모양을 고칠 일이 생기면 두 파일을
   같이 고쳐야 한다(파일 머리말에도 적어 두었다).
     at-regulator-gas.svg / at-regulator-air.svg   압력 조절밸브   (2026-11-27부터 안 씀)
     at-solenoid-gas.svg  / at-solenoid-air.svg    솔레노이드 밸브 (2026-11-27부터 안 씀)
       → gas-pre / blowe-pre는 at-pressure-switch.svg, gas-sol / blowe-sol은 at-solenoid-n2.svg
     at-blower.svg                                 송풍기 케이싱   motor-1 (2026-11-30부터 안 씀
                                                     → 현장 사진을 그린 at-blower-ring.svg)
     at-beacon.svg                                 경광등          alarm-1
     at-valve-spin.svg / at-valve.svg              컨트롤 밸브     valve-1
                                                   (연소화면 존 밸브와 같은 기기.
                                                    디스크가 도는 판과 멈춘 판 두 벌이고,
                                                    값이 1이면 spin 0이면 정지판을 쓴다
                                                    — valveSpinning)
     at-ballvalve.svg                              레버식 볼밸브   valve-2
     at-arrow-down.svg                             로내 투입 화살표 down-1 / down-2
                                                   (원본 두 파일이 같은 그림이라 하나만 쓴다)
   원본에 없던 그림(2026-11-26, 현장 사진을 그린 것):
     at-pressure-switch.svg                        질소발생기 압력 스위치    n2-pre
     at-solenoid-n2.svg                            질소발생기 솔레노이드 밸브 n2-sol

   원본 PNG는 public 폴더에 그대로 두었다. 되돌리려면 src를 원래 파일명으로 바꾸면 된다
   (motor-10, gas-pre0, blowe-pre0, gas-sol0, blowe-sol0, alarm-10, valve-10, valve-20, down-10, down-20).

   그림은 1801x742px 고정 크기다. 화면에 맞춰 줄이는 일은 이 컴포넌트를 감싸는
   쪽(AtmospherePage)에서 transform: scale로 처리한다.
   =========================================================================== */

/* valveSpinning — 주배관 위 컨트롤 밸브가 도는지. 값 자체가 아니라 결론(boolean)만
   받는다. 그림 전체가 memo로 묶여 있어서, 1초마다 오는 값을 여기까지 들이면 매 초
   다시 비교하게 된다. 기본값이 true인 것은 값 없이 써도 예전처럼 도는 그림이 나오게
   하려는 것이다.

   lang — 안에서 쓰지는 않는다. 툴팁 글이 언어를 따르는데(atmosphereArtTags) memo라
   props가 그대로면 다시 그려지지 않는다. 언어를 받아 두어 바뀔 때만 다시 그린다. */
// eslint-disable-next-line no-unused-vars
function AtmosphereOverview({ valveSpinning = true, lang }) {
  return (
    <div className="atmosphere">
      <div className="pipe-1"></div>
      <div className="pipe-2"></div>
      <div className="pipe-3"></div>
      <div className="pipe-4"></div>
      <div className="pipe-5"></div>
      <div className="pipe-6"></div>
      <div className="pipe-7"></div>
      <div className="pipe-8"></div>
      <div className="pipe-9"></div>
      <div className="pipe-10"></div>
      {/* 블로워 출구(케이싱 아래)에서 공기관으로 올라가는 세로관 — 2026-11-30 추가(atmosphereOverview.css .pipe-15) */}
      <div className="pipe-15"></div>
      <img className="blowe" src="/scada/atmosphere/blowe0.png" />
      <img className="gas" src="/scada/atmosphere/gas0.png" />
      <img className="obj-1" src="/scada/atmosphere/obj-10.png" />
      <img className="obj-2" src="/scada/atmosphere/obj-20.png" />
      <img className="obj-3" src="/scada/atmosphere/obj-30.png" />
      <img className="obj-4" src="/scada/atmosphere/obj-40.png" />
      <img
        className="valve-1"
        src={valveSpinning ? '/scada/atmosphere/at-valve-spin.svg' : '/scada/atmosphere/at-valve.svg'}
        title={rotateValveTitle()}
      />
      <img className="valve-2" src="/scada/atmosphere/at-ballvalve.svg" title={genValveTitle()} />
      {/* 2026-11-30 현장 사진(회녹색 링 블로워)으로 그림을 바꿨다. 예전 그림은 at-blower.svg로 남아 있다 */}
      <img className="motor-1" src="/scada/atmosphere/at-blower-ring.svg" title={fittingTitle('motor-1')} />
      {/* 압력·솔 네 자리는 2026-11-27부터 질소발생기 왼쪽(n2-pre / n2-sol)과 같은 그림이다
          (atmosphereOverview.css의 .blowe-pre 주석). */}
      <img className="blowe-pre" src="/scada/atmosphere/at-pressure-switch.svg" title={fittingTitle('blowe-pre')} />
      <img className="blowe-sol" src="/scada/atmosphere/at-solenoid-n2.svg" title={fittingTitle('blowe-sol')} />
      <img className="gas-pre" src="/scada/atmosphere/at-pressure-switch.svg" title={fittingTitle('gas-pre')} />
      <img className="gas-sol" src="/scada/atmosphere/at-solenoid-n2.svg" title={fittingTitle('gas-sol')} />
      {/* 컨트롤 모터 두 자리(공기·가스) — 2026-11-30 현장 사진을 그린 것. 자리는 atmosphereOverview.css의 .blowe-motor 주석 */}
      <img className="blowe-motor" src="/scada/atmosphere/at-control-motor.svg" />
      <img className="gas-motor" src="/scada/atmosphere/at-control-motor.svg" />
      <img className="down-1" src="/scada/atmosphere/at-arrow-down.svg" />
      <img className="down-2" src="/scada/atmosphere/at-arrow-down.svg" />
      <img className="alarm-1" src="/scada/atmosphere/at-beacon.svg" title={beaconTitle('alarm-1')} />
      {/* 두 번째 발생기(질소발생기) — 원본 작화에 없던 것을 2026-11-18 사용자 요청으로 덧붙였다.
          위 발생기 상자·경광등(obj-3·alarm-1)과 같은 그림을 240px 아래에 한 벌 더 놓았다.

          2026-11-26부터 주황 세로관과는 이어지지 않는다 — 예전 가지관(pipe-11)과 볼밸브(valve-3)를
          지우고, 상자 왼쪽에 압력 스위치(n2-pre)와 솔레노이드 밸브(n2-sol)를 붙여 회색 관
          (pipe-12~14)으로 '로내 투입' 판까지 따로 내린다. 자리는 atmosphereOverview.css 주석.
          태그는 경광등(alarm-2 = n2_gen_lamp)과 두 부속(FITTING_TAGS의 n2-pre / n2-sol)이다.
          상자에는 없다.

          관을 그림보다 먼저 둔다 — 부속 그림이 관 위에 얹혀야 이음부가 가려진다. */}
      <img className="obj-5" src="/scada/atmosphere/obj-30.png" />
      <img className="alarm-2" src="/scada/atmosphere/at-beacon.svg" title={beaconTitle('alarm-2')} />
      <div className="pipe-12"></div>
      <div className="pipe-13"></div>
      <div className="pipe-14"></div>
      <img className="n2-sol" src="/scada/atmosphere/at-solenoid-n2.svg" title={fittingTitle('n2-sol')} />
      <img className="n2-pre" src="/scada/atmosphere/at-pressure-switch.svg" title={fittingTitle('n2-pre')} />
    </div>
  );
}

/* memo — 감싸는 화면이 1초마다 폴링 값으로 다시 그려지는데, memo가 없으면 그때마다
   이 안의 요소까지 전부 같이 비교된다(구동 571 / 연소 328과 같은 이유).
   받는 props가 boolean 하나뿐이라 비교는 사실상 공짜고, 밸브가 실제로 멈추거나
   돌 때만 다시 그려진다. */
export default memo(AtmosphereOverview);
