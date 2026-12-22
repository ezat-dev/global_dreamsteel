import { useTranslation } from 'react-i18next';
import { LedInput } from './HmiParts';
import { TAG_ON, TAG_UNKNOWN, lampOf, tagState } from '../../api/scada/foldertagApi';

/* 자동/수동 모드 — 2026-12-07 사용자 지정으로 두 칸(자동모드·수동모드)을 버튼 하나로 합치고
   오른쪽에 MANUAL MV를 붙였다. 모양은 온도제어 존 패널 아래쪽(.tz-foot)과 같다.
     명령 modeCmd(add_valve_mode_cmd, M337) — 누름 시간을 채우면 지금 값의 반대를 쓴다(토글, 화면이 처리)
     램프 lampOf(modeCmd)(M637)            — 1 → 수동모드(빨강), 0 → 자동모드(초록)
   글자는 사전 atmosphere.json의 valve.autoMode / valve.manualMode. */

// 입력 허용 범위. 온도제어의 HH/H/L/LL처럼 실제 값을 받으면 이 표만 고치면 된다.
const RANGE = {
  sv: { min: 0, max: 1200 },
  p: { min: 0, max: 100, decimals: 1 }, // 소수 한 자리 — PLC엔 ×10 정수(AtmospherePage VALVE_DECIMALS)
  i: { min: 0, max: 2400 },
  d: { min: 0, max: 600 },
  refTemp: { min: 650, max: 1000 },
  manualMv: { min: 0, max: 100 },
};

/**
 * ADDITION CONTROL MOTOR VALVE 패널.
 *
 * 온도제어 화면과 같은 규칙을 따른다.
 *  - PV, MV      : PLC가 주는 현재값 → 표시 전용
 *  - 나머지       : 작업자 설정값 → 숫자패드로 입력
 *  - 자동모드에서는 MANUAL MV를 잠근다(제어기가 출력을 정하므로)
 *
 * @param data     { pv, sv, mv, p, i, d, refTemp, refTempLamp, manualMv }
 *                 값은 전부 화면에 그대로 찍는 문자열이다('---' 포함).
 *                 refTempLamp는 도달 램프에 붙일 클래스(' on' / '' / ' unknown').
 * @param tags     칸 이름 → 태그 이름. 툴팁에 어느 태그인지 적는 데 쓴다
 * @param onChange (field, value) => void — 숫자패드로 넣은 값을 그 태그에 쓴다
 * @param values   폴링으로 받은 { 태그이름: 값 }
 * @param modeCmd  자동/수동 토글 명령 태그. 램프는 lampOf(modeCmd)
 * @param onPress  (modeCmd) => void — 모드 버튼 누름. 뗌은 화면이 window에서 받는다
 * @param heldTag  지금 누르고 있는 태그. 진행 바를 그리는 데 쓴다
 * @param armedTag 누름 시간을 채워 값이 나간 태그. 테두리를 그리는 데 쓴다
 * @param holdMs   눌러야 하는 시간(ms)
 */
export default function AtmosValvePanel({
  data, tags = {}, lampTag = '', modeCmd = '', onChange, values, onPress, heldTag = '', armedTag = '',
  holdMs = 2000,
}) {
  const { t } = useTranslation('atmosphere');
  const set = (field) => (value) => onChange(field, value);

  /* 툴팁 — 화면의 다른 칸들과 같은 꼴로 어느 태그인지 적는다.
     PV·MV는 읽기만 하고, 나머지는 같은 태그를 읽고 쓴다. 칸 이름은 사전의 valve.<field>. */
  const title = (field, readOnly = false) => t(readOnly ? 'valve.tipRead' : 'valve.tipRw', {
    label: t(`valve.${field}`),
    tag: tags[field] ?? t('common:hmi.noTag'),
  });

  /* 수동모드인지. 램프(M637)가 1이면 수동, 0이면 자동이다.
     못 읽었으면 null — 어느 모드인지 모르는 상태와 자동을 구분해야 한다(버튼은 '---'). */
  const modeLamp = tagState(values?.[lampOf(modeCmd)]);
  const isManual = modeLamp === TAG_UNKNOWN ? null : modeLamp === TAG_ON;
  const isAuto = isManual === null ? null : !isManual;
  const modeText = isManual === null ? '---' : t(isManual ? 'valve.manualMode' : 'valve.autoMode');
  const modeClass = isManual === null ? 'is-unknown' : (isManual ? 'manual' : 'auto');
  /* 명령 태그 값을 못 읽으면 무엇을 보낼지 몰라 누름을 받지 않는다(화면의 handleTogglePress) —
     손이 안 먹는 이유가 보이게 커서를 바꾼다. */
  const cmdUnknown = tagState(values?.[modeCmd]) === TAG_UNKNOWN;

  return (
    <div className="at-valve">
      <div className="at-valve-title">{t('common:term.addValve')}</div>

      <div className="at-valve-body">
        <div className="at-valve-boxes">
          {/* 좌: 현재값 / 설정값 / 출력 */}
          <div className="at-box">
            <div className="at-field">
              <label>{t('common:term.pv')}</label>
              <LedInput value={data.pv} color="red" unit="mmV" title={title('pv', true)} readOnly />
            </div>
            <div className="at-field">
              <label>{t('common:term.sv')}</label>
              <LedInput
                value={data.sv} onChange={set('sv')} color="green" unit="mmV"
                title={title('sv')} label={t('valve.svLabel')} {...RANGE.sv}
              />
            </div>
            <div className="at-field">
              <label>{t('common:term.mv')}</label>
              <LedInput value={data.mv} color="orange" unit="%" title={title('mv', true)} readOnly />
            </div>
          </div>

          {/* 우: PID */}
          <div className="at-box">
            <div className="at-field">
              <label>P</label>
              <LedInput value={data.p} onChange={set('p')} color="blue" title={title('p')}
                label={t('valve.pLabel')} {...RANGE.p} />
            </div>
            <div className="at-field">
              <label>I</label>
              <LedInput value={data.i} onChange={set('i')} color="orange" title={title('i')}
                label={t('valve.iLabel')} {...RANGE.i} />
            </div>
            <div className="at-field">
              <label>D</label>
              <LedInput value={data.d} onChange={set('d')} color="violet" title={title('d')}
                label={t('valve.dLabel')} {...RANGE.d} />
            </div>
          </div>
        </div>

        {/* 허용 기준온도 — 램프는 도달 여부(PLC), 값은 작업자 설정 */}
        <div className="at-reftemp">
          <span
            className={`at-reftemp-lamp${data.refTempLamp ?? ''}`}
            title={t('valve.refLampTip', { tag: lampTag })}
          />
          <span className="at-reftemp-label">{t('valve.refTemp')}</span>
          <LedInput
            value={data.refTemp} onChange={set('refTemp')} color="green" unit="℃"
            title={title('refTemp')} label={t('valve.refTempLabel')} {...RANGE.refTemp}
          />
        </div>

        {/* 한 상자 — 왼쪽 자동/수동 버튼, 오른쪽 MANUAL MV(온도제어 .tz-foot 모양).
            버튼은 지금 어느 모드인지를 보여준다(초록=자동, 빨강=수동, 못 읽으면 점선 '---').
            disabled를 걸지 않는다 — 비활성 요소는 뗌 이벤트를 못 받아서 시간을
            채우기 전에 떼도 취소가 안 된다. */}
        <div className="at-foot">
          <button
            type="button"
            className={`at-mode-btn ${modeClass}`
              + (cmdUnknown ? ' is-blocked' : '')
              + (heldTag === modeCmd ? ' is-held' : '')
              + (armedTag === modeCmd ? ' is-armed' : '')}
            onPointerDown={() => onPress(modeCmd)}
            data-tag={modeCmd}
            title={t('valve.modeTip', { sec: holdMs / 1000, cmd: modeCmd, lamp: lampOf(modeCmd) })}
          >
            {modeText}
            {heldTag === modeCmd && (
              <span className="at-hold-bar" style={{ animationDuration: `${holdMs}ms` }} />
            )}
          </button>

          {/* 자동모드에서는 PID가 출력을 정하므로 수동 출력량을 손대지 못하게 잠근다
              (온도제어 화면과 같은 규칙). 모드를 못 읽었으면 열어 둔다 — 실제로 수동인데
              잠가 버리면 정작 필요할 때 손을 못 댄다. */}
          <div className={`at-manual${isAuto === true ? ' is-off' : ''}`}>
            <span className="at-manual-label">{t('common:term.manualMv')}</span>
            <LedInput
              value={data.manualMv} onChange={set('manualMv')} color="green" unit="%"
              title={title('manualMv')}
              label={t('valve.manualLabel')}
              disabled={isAuto === true}
              {...RANGE.manualMv}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
