import { forwardRef, useEffect, useRef, useState } from 'react';
import DatePicker from 'react-datepicker';
import { format, parse } from 'date-fns';
import { useTranslation } from 'react-i18next';
import CombustionStage, {
  CB_FOLDER_ID, STAGE_W, STAGE_TOTAL_H, ZONES, zoneBtnVars,
} from '../../components/scada/CombustionStage';
import { LedInput } from '../../components/scada/HmiParts';
import { useStageStretch } from '../../components/scada/useStageScale';
import useFolderTagValues from '../../components/scada/useFolderTagValues';
import useCalLocale from '../../components/scada/useCalLocale';
import {
  lampClassOf, lampOf, tagState, TAG_ON, TAG_UNKNOWN, writeTag,
} from '../../api/scada/foldertagApi';
import { getSettingList, updateSetting } from '../../api/scada/scadaSettingApi';
import { useHoldMs } from '../../components/scada/HoldMsContext';
import { beginPress, endPress } from '../../components/scada/pressGuard';
// 달력 — 라이브러리 기본 스타일 위에 AlarmHistPage.css의 .ah-cal 규칙이 HMI 톤으로 덮어쓴다(로그·트렌드와 같다)
import 'react-datepicker/dist/react-datepicker.css';
import './AlarmHistPage.css';
import './AutoHeatPage.css';

/* ===========================================================================
   자동승온 (2026-12-28 추가)

   위: 연소화면과 같은 설비 그림(CombustionStage) — 그림 맨 아래 '버너 제어 순서'까지.
       값·버튼·SV 입력이 연소화면과 똑같이 동작한다(같은 폴더·같은 태그).
   아래 왼쪽: 승온 표 — 1~3단계 존별 온도, 단계별 유지시간 설정·경과, 승온시간 설정 / 맨 아래 승온 시작온도.
   아래 오른쪽: 현재 시간·설정 시간(월·일·시·분)과 수동승온 선택·자동승온 선택·자동승온 예약 버튼.

   아래 판의 태그는 이 화면 폴더(AH_FOLDER_ID)에 있다. 주소는 사용자가 준 표 그대로다(R1000~,
   버튼 M550~M552 / 램프 L1050~L1052).

   현재 시간은 PLC 값이 아니라 이 기기의 지금 시각이다. 설정 시간(자동승온 예약 시각)도 PLC로
   보내지 않는다 — 웹 설정(scada_setting의 auto_heat_reserve_at)에 두고, 서버
   (AutoHeatReserveScheduler)가 지금 시각(분까지)이 그 시각과 같으면 M553(auto_heat_reserve_start_cmd)을
   1, 아니면 0으로 둔다(2026-12-28 사용자 지정, 12-30 0/1 규칙으로 변경). 화면을 떠나거나 로그아웃돼도 예약이 지켜지게 서버가 맡는다.

   화면 글자는 사전 i18n/{ko,en}/autoHeat.json에 있다.
   =========================================================================== */

/* 이 화면 아래 판의 PLC 태그가 든 폴더 — ez_scada.folders.id (폴더 이름 '자동승온').
   DB에 만든 행의 id와 반드시 같아야 한다. 틀리면 오류가 아니라 태그 0개 응답으로
   조용히 실패하니, 값이 전부 '---'로 나오면 여기를 먼저 본다. */
const AH_FOLDER_ID = 14;

const STEPS = [1, 2, 3];

// 태블릿 폭 — 연소화면(CombustionPage의 NARROW_MQ)과 같은 기준
const NARROW_MQ = '(max-width: 1100px)';

/* 승온 표의 태그. 칸마다 자기 태그가 있다 — 주소가 같아 보여도 이름은 따로 둔다
   (현장에서 주소만 고치면 되게).
     승온 시작온도      auto_heat_start_temp_sv           R1000 (7존 공통 한 칸)
     k단계 n존 온도     auto_heat_step{k}_z{n}_temp_sv    1존 R1101~1103, 2존 R1111~ … 7존 R1161~1163
     k단계 유지시간     auto_heat_step{k}_hold_time_sv    R1171~1173 (분)
     k단계 경과시간     auto_heat_step{k}_hold_time_pv    R1181~1183 (분, 입력도 받는다)
     k단계 승온시간     auto_heat_step{k}_heat_time_sv    R1002~1004 (분)
   시간 세 칸 모두 읽는 태그와 쓰는 태그가 같다. */
const START_TEMP_TAG = 'auto_heat_start_temp_sv';
const stepTempTag = (k, n) => `auto_heat_step${k}_z${n}_temp_sv`;
const holdSetTag = (k) => `auto_heat_step${k}_hold_time_sv`;
const holdElapsedTag = (k) => `auto_heat_step${k}_hold_time_pv`;
const heatTimeTag = (k) => `auto_heat_step${k}_heat_time_sv`;

/* k단계 진행 상태 — 1인 상태로 그 단계 줄 머리 칸이 램프처럼 켜진다(2026-12-30 사용자 지정).
   태그는 단계마다 셋, 주소는 사용자가 준 표 그대로:
     승온 중    auto_heat_step{k}_heating     M880 / M883 / M886  → 주황
     유지 대기  auto_heat_step{k}_hold_wait   M881 / M884 / M887  → 노랑
     유지 중    auto_heat_step{k}_holding     M882 / M885 / M888  → 초록
   둘 이상 1이면 앞의 것(승온 중 → 유지 대기 → 유지 중 순)을 보인다. */
const STEP_STATES = [
  { key: 'heating', cls: ' is-heating' },
  { key: 'holdWait', suffix: 'hold_wait', cls: ' is-hold-wait' },
  { key: 'holding', cls: ' is-holding' },
];
const stepStateTag = (k, s) => `auto_heat_step${k}_${s.suffix ?? s.key}`;

/* 온도 칸 허용 범위(℃) — 존 SV와 같다 */
const TEMP_MIN = 0;
const TEMP_MAX = 1000;
/* 시간 칸(유지·경과·승온) 허용 범위(분) */
const TIME_MIN = 0;
const TIME_MAX = 3000;
const TIME_RANGE = { min: TIME_MIN, max: TIME_MAX };

/* 현재 시간·설정 시간 — 월·일·시·분 네 칸. fmt는 date-fns 형식 */
const TIME_FIELDS = [
  { key: 'month', fmt: 'MM' },
  { key: 'day', fmt: 'dd' },
  { key: 'hour', fmt: 'HH' },
  { key: 'min', fmt: 'mm' },
];

/* 자동승온 예약 시각 — scada_setting의 키와 값 형식. 서버(AutoHeatReserveScheduler)와 같아야 한다 */
const RESERVE_KEY = 'auto_heat_reserve_at';
const RESERVE_FMT = 'yyyy-MM-dd HH:mm';
// 예약이 차면 서버가 보내는 태그(M553) — 툴팁에만 쓴다(화면은 이 태그를 쓰지 않는다)
const RESERVE_START_TAG = 'auto_heat_reserve_start_cmd';
// 다른 기기에서 바꾸거나 서버가 보내고 비운 것을 따라가는 주기
const RESERVE_POLL_MS = 3000;

const parseReserve = (v) => {
  if (!v) return null;
  const d = parse(v, RESERVE_FMT, new Date());
  return Number.isNaN(d.getTime()) ? null : d;
};

/** 월·일·시·분 네 칸. date가 없으면 '--' */
function TimeFields({ date, color, t }) {
  return TIME_FIELDS.map((f) => (
    <span className="auh-time-field" key={f.key}>
      <span className={`hmi-led-input led-sm led-${color} is-readonly`}>
        {date ? format(date, f.fmt) : '--'}
      </span>
      <span className="hmi-led-unit">{t(`time.${f.key}`)}</span>
    </span>
  ));
}

/* 설정 시간 칸 — 달력(DatePicker)이 customInput으로 감싼다. 누르면 달력이 열린다.
   DatePicker가 onClick을 넣어 주므로 ref를 받아 넘겨야 한다. */
const ReserveBox = forwardRef(({ onClick, date, title, t }, ref) => (
  <button type="button" ref={ref} className="auh-time-box auh-time-btn" onClick={onClick} title={title}>
    <TimeFields date={date} color="green" t={t} />
  </button>
));
ReserveBox.displayName = 'ReserveBox';

/** 이 기기의 지금 시각 — 매 정각 초에 맞춰 1초마다(ScadaClock과 같은 방식) */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let interval;
    const timeout = setTimeout(() => {
      setNow(new Date());
      interval = setInterval(() => setNow(new Date()), 1000);
    }, 1000 - (Date.now() % 1000));
    return () => { clearTimeout(timeout); clearInterval(interval); };
  }, []);
  return now;
}

/* 오른쪽 아래 버튼 — 누름 시간을 채우면 1, 떼면 0(다른 화면의 조작 버튼과 같다).
   색은 램프(명령 이름 + '_lamp')가 정한다 — 1이면 초록(수동승온 선택만 빨강, 2026-12-29 사용자 지정),
   0이면 회색, 못 읽으면 점선.
   사진처럼 위 줄에 수동·자동 선택 둘, 아래 줄 가운데에 예약 하나. */
const HEAT_BUTTONS = [
  { key: 'manual', cmd: 'auto_heat_manual_select_cmd', on: ' is-alarm' }, // M552 / 램프 L1052
  { key: 'auto', cmd: 'auto_heat_auto_select_cmd' },        // M551 / 램프 L1051
  { key: 'reserve', cmd: 'auto_heat_auto_reserve_cmd' },    // M550 / 램프 L1050
];

export default function AutoHeatPage() {
  const { t } = useTranslation('autoHeat');

  /* 그림 배율 — 연소화면과 같은 방식(가로·세로를 각각 칸에 맞춘다). 아래 판 높이를 연소화면의
     무대 밖 판 둘(개별연소 + 경보·조작판)과 같게 잡아서 그림 크기도 연소화면과 같다. */
  const [stageRef, scale] = useStageStretch(STAGE_W, STAGE_TOTAL_H);

  /* MAIN GAS·연소 BLOWER 버튼(과 판) 크기를 연소화면과 같게 — 연소화면은 아래 존 버튼을 재서
     넘기는데 이 화면엔 그 버튼이 없어 같은 식으로 계산한다(zoneBtnVars). 태블릿 폭에선 높이가 다르다. */
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW_MQ).matches);
  useEffect(() => {
    const mq = window.matchMedia(NARROW_MQ);
    const onChange = () => setNarrow(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const btnVars = zoneBtnVars(scale, narrow);

  /* 두 폴더를 폴링한다 — 그림은 연소화면 폴더, 아래 판은 이 화면 폴더.
     C#이 메모리에 들고 있는 값을 받아오는 것이라 PLC 왕복은 늘지 않는다. */
  const { values: cbValues, error: cbError } = useFolderTagValues(CB_FOLDER_ID);
  const { values: ahValues, error: ahError } = useFolderTagValues(AH_FOLDER_ID);

  const [writeError, setWriteError] = useState('');

  /* 누름 시간(엔지니어링 화면, 기본 2초). 그림 위 버튼과 아래 버튼이 같은 누름 상태를 쓴다 —
     둘을 동시에 누르는 상황을 만들지 않기 위해서다. */
  const holdMs = useHoldMs();
  const [heldTag, setHeldTag] = useState('');
  const [armedTag, setArmedTag] = useState('');

  /* 누름 상태를 ref로도 들고 있는다. window 이벤트 핸들러가 state를 보면 첫 렌더의
     값에 갇히고, 뗌을 놓치면 비트가 1로 남는다. 어느 폴더의 태그인지도 같이 든다. */
  const heldRef = useRef(null);   // { name, folderId }
  const armedRef = useRef(false);
  const holdTimerRef = useRef(null);
  // 쓰기 순서를 지키는 사슬 — 1이 끝난 뒤에 0을 보낸다
  const chainRef = useRef(Promise.resolve());

  /* 누르는 순간에는 아무것도 보내지 않는다 — holdMs를 채워야 1이 나가고, 떼면 0. */
  const handlePress = (name, folderId) => {
    if (heldRef.current) return;   // 두 개를 동시에 누르는 상황은 만들지 않는다
    heldRef.current = { name, folderId };
    armedRef.current = false;
    setHeldTag(name);
    setArmedTag('');
    setWriteError('');

    holdTimerRef.current = setTimeout(() => {
      armedRef.current = true;
      // 지금부터 이 버튼의 0이 나가야 한다 — 그 전에는 로그인 화면으로 넘어가지 않는다(pressGuard)
      beginPress();
      setArmedTag(name);
      chainRef.current = writeTag(folderId, name, 1)
        .catch((e) => setWriteError(`${name} — ${e.message}`));
    }, holdMs);
  };

  const handleRelease = () => {
    const held = heldRef.current;
    if (!held) return;
    heldRef.current = null;
    setHeldTag('');
    setArmedTag('');

    clearTimeout(holdTimerRef.current);
    holdTimerRef.current = null;

    // 누름 시간을 못 채웠으면 1을 보낸 적이 없으니 0도 보낼 필요가 없다
    if (!armedRef.current) return;
    armedRef.current = false;

    /* 1이 실패했어도 0은 보낸다(확실히 내리는 쪽이 안전하다).
       log=false — 누름의 자동 해제라 로그에 남기지 않는다. */
    const { name, folderId } = held;
    chainRef.current = chainRef.current
      .then(() => writeTag(folderId, name, 0, false))
      .catch((e) => setWriteError(t('common:hmi.releaseFailed', { name, msg: e.message })))
      .finally(endPress);
  };

  /* 뗌은 window에서 받는다 — 버튼 밖에서 떼도, 창이 포커스를 잃어도 반드시 0이 나가게.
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

  /* 숫자 쓰기 — 숫자패드의 [입력]이 이미 확인 단계라 누름 시간을 요구하지 않는다. */
  const handleWrite = (folderId, tag, value) => {
    const num = Math.round(Number(value));
    if (!Number.isFinite(num)) return;
    setWriteError('');
    writeTag(folderId, tag, num)
      .catch((e) => setWriteError(`${tag} — ${e.message}`));
  };

  // 그림 위 존 SV — 연소화면과 같다(표시 tic_zN_sv / 입력 tic_zN_sv_cmd)
  const handleZoneSv = (n, value) => handleWrite(CB_FOLDER_ID, `tic_z${n}_sv_cmd`, value);

  /* ── 현재 시간 / 자동승온 예약(설정 시간) ───────────────────────────── */
  const now = useNow();
  const calLocale = useCalLocale();

  // 서버에 저장된 예약 시각(Date). null이면 예약 없음
  const [reserveAt, setReserveAt] = useState(null);
  // 달력을 연 동안 고르고 있는 값 — 닫을 때 한 번만 저장한다(날짜만 고른 중간 값이 저장되지 않게)
  const [draft, setDraft] = useState(null);
  /* 같은 값을 ref로도 든다 — PC에서는 시각을 누르면 onChange와 달력 닫힘이 한 번에 일어나서,
     닫힘 처리 시점에는 state가 아직 바뀌기 전이다 */
  const draftRef = useRef(null);
  const pickDraft = (d) => { draftRef.current = d; setDraft(d); };

  const loadReserve = (autoPoll) => getSettingList({ autoPoll })
    .then((res) => {
      const row = (res.data ?? []).find((r) => r.settingKey === RESERVE_KEY);
      setReserveAt(parseReserve(row?.settingValue));
    })
    .catch(() => { /* 마지막 값을 그대로 둔다 */ });

  /* 처음 한 번 + 3초마다. 다른 기기에서 바꾼 예약·취소를 따라간다(신호를 보낸 뒤에도 서버는 값을 비우지 않는다).
     달력을 연 동안에는 고르던 값을 덮지 않도록 그 사이 받은 값은 reserveAt에만 둔다. */
  useEffect(() => {
    loadReserve(false);
    const timer = setInterval(() => loadReserve(true), RESERVE_POLL_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveReserve = (date) => {
    setWriteError('');
    if (date && date <= new Date()) {
      setWriteError(t('reservePast'));
      return;
    }
    const value = date ? format(date, RESERVE_FMT) : '';
    updateSetting(RESERVE_KEY, value)
      .then(() => setReserveAt(date))
      .catch((e) => setWriteError(`${RESERVE_KEY} — ${e.message}`));
  };

  const handleCalClose = () => {
    const picked = draftRef.current;
    pickDraft(null);
    if (!picked) return;
    // 같은 값이면 저장하지 않는다(달력을 열었다 그냥 닫은 경우)
    if (reserveAt && picked.getTime() === reserveAt.getTime()) return;
    // 날짜만 고르면 시각은 전에 있던 값(없으면 00:00)이 붙는다 — 지나간 시각이면 saveReserve가 막는다
    saveReserve(picked);
  };

  // 오늘은 지금 이후 시각만 고르게 한다(서버도 지나간 시각은 받지 않는다)
  const futureOnly = (d) => d.getTime() > Date.now();

  /** 아래 판 값 — 못 받았으면 '---'(0으로 그리면 실제 값으로 오해한다) */
  const ahText = (tag) => {
    const v = ahValues?.[tag];
    return v == null || v === '' ? '---' : String(v);
  };

  /** k단계 줄 머리 칸 — 진행 상태 램프. 켜진 상태가 없으면 지금처럼 꺼진 칸,
      하나도 못 읽었으면 점선(꺼진 것으로 그리면 진행 중인 단계를 멈춘 것으로 보인다) */
  const stepHead = (k) => {
    const states = STEP_STATES.map((s) => tagState(ahValues?.[stepStateTag(k, s)]));
    const lit = STEP_STATES.find((s, i) => states[i] === TAG_ON);
    const unknown = !lit && states.some((st) => st === TAG_UNKNOWN);
    const tags = STEP_STATES.map((s) => stepStateTag(k, s)).join(' · ');
    return (
      <th
        scope="row"
        className={`auh-step-head${lit ? lit.cls : ''}${unknown ? ' is-unknown' : ''}`}
        title={t('stepStateTip', { n: k, tags })}
      >
        {/* 켜지면 이름 대신 'k단계 승온 중'처럼 상태를 보인다(2026-12-30 사용자 지정) */}
        {lit
          ? <span className="auh-step-state">{t(`stepState.${lit.key}`, { n: k })}</span>
          : <span className="auh-step-name">{t('row.step', { n: k })}</span>}
      </th>
    );
  };

  /** 승온 표의 입력 칸 하나 */
  const svCell = (tag, what, range = {}) => (
    <LedInput
      value={ahText(tag)}
      onChange={(v) => handleWrite(AH_FOLDER_ID, tag, v)}
      color="green"
      size="sm"
      label={what}
      title={t('cellTip', { what, tag })}
      min={range.min}
      max={range.max}
    />
  );

  return (
    /* cb-page — 연소화면의 판 배치·어두운 테마 규칙(CombustionPage.css)을 그대로 받는다 */
    <div className="cb-page auh-page hmi-dark">
      <CombustionStage
        stageRef={stageRef}
        scale={scale}
        styleVars={btnVars}
        tagValues={cbValues}
        onPress={(name) => handlePress(name, CB_FOLDER_ID)}
        heldTag={heldTag}
        armedTag={armedTag}
        holdMs={holdMs}
        onZoneSv={handleZoneSv}
      />

      <div className="auh-bottom">
        {/* ===== 승온 표 ===== */}
        <div className="auh-table-wrap">
          <table className="auh-table">
            <colgroup>
              <col className="auh-col-head" />
              {ZONES.map((n) => <col key={n} />)}
              <col /><col /><col />
            </colgroup>
            <thead>
              <tr>
                <th aria-hidden="true" />
                {ZONES.map((n) => <th key={n}>{t('common:term.zone', { n })}</th>)}
                <th>{t('col.holdSet')}</th>
                <th>{t('col.holdElapsed')}</th>
                <th>{t('col.heatTime')}</th>
              </tr>
            </thead>
            <tbody>
              {STEPS.map((k) => (
                <tr key={k}>
                  {stepHead(k)}
                  {ZONES.map((n) => (
                    <td key={n}>
                      {svCell(
                        stepTempTag(k, n),
                        t('cell.stepTemp', { n: k, zone: t('common:term.zone', { n }) }),
                        { min: TEMP_MIN, max: TEMP_MAX },
                      )}
                    </td>
                  ))}
                  <td>{svCell(holdSetTag(k), t('cell.holdSet', { n: k }), TIME_RANGE)}</td>
                  <td>{svCell(holdElapsedTag(k), t('cell.holdElapsed', { n: k }), TIME_RANGE)}</td>
                  <td>{svCell(heatTimeTag(k), t('cell.heatTime', { n: k }), TIME_RANGE)}</td>
                </tr>
              ))}
              {/* 승온 시작온도 — 맨 아랫줄(2026-12-30 사용자 요청) */}
              <tr>
                <th scope="row">{t('row.startTemp')}</th>
                {/* 7존 공통 한 칸 */}
                <td colSpan={ZONES.length} className="auh-span">
                  {svCell(START_TEMP_TAG, t('cell.startTemp'), { min: TEMP_MIN, max: TEMP_MAX })}
                </td>
                {/* 이 줄에는 시간 칸이 없다(사진의 회색 칸) */}
                <td className="is-empty" /><td className="is-empty" /><td className="is-empty" />
              </tr>
            </tbody>
          </table>
        </div>

        {/* ===== 시간 + 승온 버튼 ===== */}
        <div className="auh-side">
          <div className="auh-time">
            {/* 현재 시간 — 이 기기의 지금 시각(PLC 값이 아니다) */}
            <div className="auh-time-row is-now">
              <span className="auh-time-label">{t('time.now')}</span>
              <span className="auh-time-box" title={t('nowTip')}>
                <TimeFields date={now} color="yellow" t={t} />
              </span>
              {/* 아래 줄 ✕ 자리만큼 비워 둔다 — 두 줄의 검은 판 폭과 숫자 칸 줄을 맞춘다 */}
              <span className="auh-time-clear is-spacer" aria-hidden="true" />
            </div>
            {/* 설정 시간 — 자동승온 예약 시각. 누르면 달력이 열리고, 닫을 때 저장한다 */}
            <div className="auh-time-row is-set">
              <span className="auh-time-label">{t('time.set')}</span>
              <DatePicker
                {...calLocale}
                selected={draft ?? reserveAt}
                onChange={pickDraft}
                onCalendarOpen={() => pickDraft(reserveAt)}
                onCalendarClose={handleCalClose}
                showTimeSelect
                timeIntervals={1}
                minDate={now}
                filterTime={futureOnly}
                dateFormat={RESERVE_FMT}
                calendarClassName="ah-cal"
                popperClassName="ah-cal-pop"
                popperPlacement="top-end"
                wrapperClassName="auh-time-pick"
                customInput={(
                  <ReserveBox
                    date={draft ?? reserveAt}
                    t={t}
                    title={t('reserveTip', { tag: RESERVE_START_TAG })}
                  />
                )}
              />
              {/* 예약 취소 — 자리는 늘 차지하고 예약이 있을 때만 보인다(2026-12-29 사용자 결정).
                  있을 때만 그리면 ✕가 생길 때마다 판 폭·숫자 칸 줄이 바뀐다 */}
              <button
                type="button"
                className={`auh-time-clear${reserveAt ? '' : ' is-hidden'}`}
                onClick={() => saveReserve(null)}
                disabled={!reserveAt}
                tabIndex={reserveAt ? undefined : -1}
                title={reserveAt ? t('time.clear') : undefined}
                aria-label={t('time.clear')}
                aria-hidden={reserveAt ? undefined : 'true'}
              >
                ✕
              </button>
            </div>
          </div>

          <div className="auh-btns">
            {HEAT_BUTTONS.map((b) => (
              /* disabled를 걸지 않는다 — 비활성 요소는 뗌 이벤트를 못 받아서 비트가 1로 남는다 */
              <button
                type="button"
                key={b.key}
                className={`cb-action-lamp hmi-lampbox auh-btn auh-btn--${b.key}`
                  + lampClassOf(ahValues, b.cmd, b.on ?? ' is-on')
                  + (heldTag === b.cmd ? ' is-held' : '')
                  + (armedTag === b.cmd ? ' is-armed' : '')}
                onPointerDown={() => handlePress(b.cmd, AH_FOLDER_ID)}
                data-tag={b.cmd}
                title={t('common:hmi.holdSend', { cmd: b.cmd, lamp: lampOf(b.cmd), sec: holdMs / 1000 })}
              >
                {t(`btn.${b.key}`)}
                {heldTag === b.cmd && (
                  <span className="cb-hold-bar" style={{ animationDuration: `${holdMs}ms` }} />
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 쓰기 실패·값 수신 실패 안내 */}
      {(writeError || cbError || ahError) && (
        <div className="hmi-toast">{writeError || cbError || ahError}</div>
      )}
    </div>
  );
}
