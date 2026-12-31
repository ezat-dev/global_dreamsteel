import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LedInput } from './HmiParts';
import useRealTagValues from './useRealTagValues';
import { writeRealTag } from '../../api/scada/foldertagApi';

/* ===========================================================================
   엔지니어링 '버너제어 5~7존' 탭의 넷째 칸(우측 하단, 존 판이 셋뿐이라 비어 있던 자리)에
   놓는 '속도비' 판 — 2026-12-31 사용자 지시.

   값은 PLC의 실수(Real 32bit)다. 정수 태그(folders_tags)가 아니라 실수 태그
   (ez_scada.real_folders_tags) 폴더 16에 둔다 — C#이 워드 두 개를 실수로 바꿔 준다.
     입구 TABLE 속도비  eng_charge_table_speed_ratio     R870
     메인 TABLE 속도비  eng_main_table_speed_ratio       R872
     출구 TABLE 속도비  eng_discharge_table_speed_ratio  R874
   소수 한 자리로 보이고 넣는다. 실수라 ×10 정수 변환은 하지 않는다.
   범위는 두지 않는다(사용자 지시). 누가 고칠 수 있는지는 사용자 권한 설정으로 따로 정한다.

   이 탭을 볼 때만 폴링한다(탭을 떠나면 이 판이 내려가며 멈춘다).
   폴더 id가 틀리면 오류가 아니라 칸이 전부 '---'로 남는다 — 그때 이 숫자를 먼저 본다.
   =========================================================================== */
export const SPEED_RATIO_FOLDER_ID = 16;
const DECIMALS = 1;

const ITEMS = [
  { key: 'charge', tag: 'eng_charge_table_speed_ratio' },      // R870
  { key: 'main', tag: 'eng_main_table_speed_ratio' },          // R872
  { key: 'discharge', tag: 'eng_discharge_table_speed_ratio' }, // R874
];

export default function EngSpeedRatioPanel() {
  const { t } = useTranslation('engineering');
  const values = useRealTagValues(SPEED_RATIO_FOLDER_ID);
  const [writeError, setWriteError] = useState('');

  // 못 읽었으면 0이 아니라 '---' — 0으로 그리면 "설정이 0"으로 읽힌다
  const text = (tag) => {
    const v = values?.[tag];
    const n = v == null || v === '' ? NaN : Number(v);
    return Number.isFinite(n) ? n.toFixed(DECIMALS) : '---';
  };

  const handleWrite = (tag, value) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return;
    setWriteError('');
    // 숫자패드가 소수 한 자리까지만 받는다. toFixed는 부동소수 꼬리를 지우는 것뿐이다
    writeRealTag(SPEED_RATIO_FOLDER_ID, tag, n.toFixed(DECIMALS))
      .catch((e) => setWriteError(`${tag} — ${e.message}`));
  };

  return (
    <section className="hmi-group bz-panel eng-speed-panel">
      <span className="hmi-group-title">{t('speedRatio.title')}</span>
      <ol className="bz-list">
        {ITEMS.map((it) => {
          const label = t(`speedRatio.${it.key}`);
          return (
            <li className="bz-row" key={it.tag}>
              <span className="bz-label">{label}</span>
              <span className="bz-value">
                <LedInput
                  value={text(it.tag)}
                  onChange={(v) => handleWrite(it.tag, v)}
                  color="green"
                  size="sm"
                  label={label}
                  title={`${label} / ${it.tag}`}
                  decimals={DECIMALS}
                />
              </span>
            </li>
          );
        })}
      </ol>

      {writeError && <div className="hmi-toast">{writeError}</div>}
    </section>
  );
}
