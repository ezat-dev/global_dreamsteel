import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import CombustionStage, {
  CB_FOLDER_ID, STAGE_W, STAGE_TOTAL_H, ZONES, ZONE_STEP, topCx,
} from '../../components/scada/CombustionStage';
import HmiTable from '../../components/scada/HmiTable';
import ZoneBurnerModal from '../../components/scada/ZoneBurnerModal';
import { useStageStretch } from '../../components/scada/useStageScale';
import useFolderTagValues from '../../components/scada/useFolderTagValues';
import useAlarmList from '../../components/scada/useAlarmList';
import {
  lampClassOf, lampOf, tagState, writeTag, TAG_ON, TAG_UNKNOWN,
} from '../../api/scada/foldertagApi';
import { useHoldMs } from '../../components/scada/HoldMsContext';
import { beginPress, endPress } from '../../components/scada/pressGuard';
import { ALL_PURGE_TAGS, purgeState } from '../../components/scada/purgeLamp';
// 작화 도구가 뽑아준 설비 그림 스타일. 우리 CSS보다 먼저 깐다.
import './combustionOverview.css';
import './CombustionPage.css';

/* ===========================================================================
   연소화면

   설비 그림 무대(작화 + 개도·존 PV/SV·MAIN GAS/BLOWER 판)는 CombustionStage가 그린다
   (2026-12-28 — 자동승온 화면이 같은 그림을 쓰게 되어 떼어 냈다). 좌표·태그 설명도 거기 있다.
   이 파일은 무대 밖 판 — 존별 연소 ON/OFF·개별연소, 경보 목록, 실화·버너 알람·퍼지 조작판 —
   과 누름 버튼·쓰기를 맡는다.

   화면 글자(설비 이름·램프·툴팁)는 사전 i18n/{ko,en}/combustion.json에 있다. 아래 표에는
   위치와 태그만 두고 글자는 키로 찾는다 — 램프 lamp.<태그>, 조작판 제목 action.<key>.
   =========================================================================== */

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

  const { t } = useTranslation('combustion');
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

  /* 개별연소 모달을 띄운 존 번호. null이면 닫힘.
     존마다 창을 따로 두지 않고 번호만 바꿔 끼운다 — 내용이 존 번호로만 갈린다. */
  const [burnerZone, setBurnerZone] = useState(null);

  /* PLC 태그 값 — 이 화면이 한 번만 폴링해서 무대·모달까지 같이 쓴다.
     모달이 따로 폴링하면 창을 열 때마다 요청이 하나 더 붙는다.

     조작 버튼을 누른 뒤에도 PLC를 따로 바로 읽지 않는다 — 바뀐 램프는 0.9초 폴링으로만
     들어온다(10/30 사용자 결정, foldertagApi의 PLC_POLL_MS). */
  const { values: tagValues, error: tagValueError } = useFolderTagValues(CB_FOLDER_ID);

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

  /* 존 SV — 표시는 tic_zN_sv(Working SV, 실제 적용 중인 목표값), 입력은 tic_zN_sv_cmd(설정 SV).
     온도제어·구동화면과 같은 PLC 주소라 한 곳에서 바꾸면 나머지에도 1초 안에 반영된다.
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
      <CombustionStage
        stageRef={stageRef}
        scale={scale}
        styleVars={btnVars}
        tagValues={tagValues}
        onPress={handlePress}
        heldTag={heldTag}
        armedTag={armedTag}
        holdMs={holdMs}
        onZoneSv={handleZoneSv}
      />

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
