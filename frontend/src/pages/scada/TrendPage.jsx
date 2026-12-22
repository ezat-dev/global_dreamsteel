import { useEffect, useMemo, useRef, useState } from 'react';
import DatePicker from 'react-datepicker';
import { format, subHours } from 'date-fns';
import { useTranslation } from 'react-i18next';
import appI18n from '../../i18n';
import { IconFileSpreadsheet, IconPhotoDown } from '@tabler/icons-react';
import Highcharts from 'highcharts';
/* 차트를 그림 파일로 저장하는 기능. 두 모듈이 한 쌍이다 —
   exporting이 기능을 붙이고, offline-exporting이 '브라우저에서 직접 그리기'를 더한다.

   offline-exporting이 없으면 Highcharts는 차트를 export.highcharts.com으로 보내
   이미지를 받아온다. 폐쇄망에서는 그냥 실패하고, 무엇보다 설비 데이터가 바깥으로
   나가서는 안 된다. 아래 chartOptions에서 fallbackToExportServer: false로
   그 경로를 아예 막아 둔다(모듈을 빼먹어도 조용히 인터넷으로 나가지 않게).

   13.x부터는 import만 하면 스스로 등록된다(예전처럼 함수로 부르지 않는다). */
import 'highcharts/modules/exporting';
import 'highcharts/modules/offline-exporting';
import HighchartsReact from 'highcharts-react-official';
import 'react-datepicker/dist/react-datepicker.css';
import { getTrend, getTrendRangeList, saveTrendFile } from '../../api/scada/trendApi';
import { getTrendMemoList } from '../../api/scada/trendMemoApi';
import TrendMemoModal from '../../components/scada/TrendMemoModal';
import TrendRangeModal from '../../components/scada/TrendRangeModal';
import { useAuth } from '../../context/AuthContext';
import { downloadRowsXlsx } from '../../components/scada/downloadXlsx';
import useCalLocale from '../../components/scada/useCalLocale';
import './TrendPage.css';

/* ===========================================================================
   트랜드 — 온도 태그의 시계열 추이

   ez_scada.tb_temp_snapshot을 조회한다. 실시간 값(다른 화면의 1초 폴링)과 경로가 다르다 —
   C#의 TempMonitorService가 30초마다 PLC를 읽어 스냅샷 한 행씩 DB에 적재하고,
   이 화면은 그 이력을 자바를 거쳐 받는다.
   =========================================================================== */

const TIME_FORMAT = 'yyyy-MM-dd HH:mm';

/* 조회 파라미터로 보낼 형식. DB의 record_time이 datetime이라 이 형태로 비교된다. */
const QUERY_FORMAT = 'yyyy-MM-dd HH:mm:ss';

/* 파일 이름에 넣을 형식. 콜론·공백은 파일 이름에 쓰기 나쁘고, 시트 이름에서는
   콜론이 아예 금지 문자다. */
const FILE_FORMAT = 'yyyyMMdd_HHmm';

/* 서버 저장 결과 안내를 띄워 두는 시간. 그 뒤에는 저절로 사라진다 — 내려받기는 이미
   끝난 일이라 오래 붙잡아 둘 내용이 아니다. 실패 안내는 조금 더 길게 둔다. */
const SAVE_NOTE_MS = 6000;
const SAVE_FAIL_NOTE_MS = 12000;

/**
 * Highcharts가 내려받으려고 만든 SVG를 같은 크기·배율의 PNG(Blob)로 그린다.
 * Highcharts가 PNG를 만드는 방식(SVG → 그림 → 캔버스)과 같다 — 그래서 PC에 받은 그림과
 * 서버 사본이 같은 모양이다. Highcharts 내부 함수(Exporting.imageToDataURL)는 문서상 internal이라
 * 버전이 바뀌면 없어질 수 있어 쓰지 않고 같은 일을 여기서 한다.
 */
async function svgToPngBlob(svg, scale) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('svg load failed'));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.width * scale;
    canvas.height = img.height * scale;
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('png encode failed'))), 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* 오른쪽 판의 한 줄 = 차트의 한 선. 목록이 하나뿐이라 판의 이름·색과 그래프의
   이름·색이 어긋날 수 없고, 줄의 토글이 곧 그 선의 표시 여부가 된다.

   key는 서버 응답의 필드명이다(tb_temp_snapshot의 컬럼 zone1_pv → zone1Pv).
   color는 참고 화면의 LED 색을 따른다. O2만 단위가 mmV이고 나머지는 ℃다
   (단위가 다르면 y축도 갈라진다 — 아래 chartOptions의 yAxis 참고).

   참고 화면에는 예열대·냉각대(1)·냉각대(2)도 있었는데, 이 설비에는 해당 PLC 태그가
   없어서 뺐다. 태그가 생기면 tb_temp_tag에 넣고(C#이 스냅샷 컬럼을 자동 추가한다)
   여기에 줄을 추가하면 된다. */
/* 존 선은 zone 번호만 두고 이름은 rowLabel이 언어에 맞춰 만든다(한글 1존 / 영어 1ZONE).
   O2는 두 언어가 같아 label을 그대로 쓴다. */
const VALUE_ROWS = [
  { key: 'zone1Pv', zone: 1, color: '#ff8fa3', unit: '℃' },
  { key: 'zone2Pv', zone: 2, color: '#ffe000', unit: '℃' },
  { key: 'zone3Pv', zone: 3, color: '#ff8c00', unit: '℃' },
  { key: 'zone4Pv', zone: 4, color: '#ff1a1a', unit: '℃' },
  { key: 'zone5Pv', zone: 5, color: '#ff00e0', unit: '℃' },
  /* 참고 화면은 #9933ff였는데 어두운 바탕에서 가라앉아 한 단 밝게 올렸다 */
  { key: 'zone6Pv', zone: 6, color: '#a86bff', unit: '℃' },
  { key: 'zone7Pv', zone: 7, color: '#c8a2ff', unit: '℃' },
  /* O2는 참고 화면에서 4ZONE과 같은 빨강이었다. 값 판에서는 이름이 붙어 구분되지만
     차트에서는 같은 색 선 두 개가 겹쳐 어느 쪽인지 알 수 없다. 단위도 축도 다른
     값이라(오른쪽 mmV) 아예 계열이 다른 청록으로 뗐다. */
  { key: 'o2Pv', label: 'O2', color: '#22d3ee', unit: 'mmV' },
];

/** 선 이름 — 지금 언어로. 차트 설정(chartOptions)은 i18n.language가 바뀌면 다시 만들어진다 */
const rowLabel = (r) => (r.zone ? appI18n.t('common:term.zone', { n: r.zone }) : r.label);

/* 차트 안쪽 색. CSS 변수는 Highcharts가 못 읽으므로(캔버스가 아니라 SVG 속성으로
   들어간다) 여기에 같은 값을 둔다 — TrendPage.css의 --g-ink/--g-muted와 짝이다. */
const INK = '#eaf0f8';
const AX_TEXT = '#9aa8bd';
const AX_LINE = 'rgba(255, 255, 255, .28)';
const GRID_LINE = 'rgba(255, 255, 255, .10)';

// 빠른 조회 버튼 — 지금부터 N시간 전까지
const QUICK_HOURS = [1, 3, 6, 12, 24];

const DEFAULT_HOURS = 24;

/* 자동갱신 주기. C#의 TempMonitorService가 30초마다 스냅샷 한 행을 넣으므로
   그보다 자주 물어도 새 데이터가 없다. */
const FOLLOW_MS = 30000;

/* 그래프를 끌어서(마우스 드래그·두 손가락 핀치) 고른 구간이 이보다 좁으면 조회하지 않는다 —
   클릭하다 손이 살짝 밀린 것까지 조회로 받으면 화면이 엉뚱하게 바뀐다(2026-12-07 사용자 지정). */
const MIN_SELECT_MS = 60 * 1000;

/* 오므리기(축소)로 넓힐 수 있는 가장 긴 구간. 30초 스냅샷이라 7일이면 2만 행쯤이다 —
   24시간 응답이 600KB를 넘으므로 이보다 길면 태블릿에서 받고 그리는 데 오래 걸린다. */
const MAX_ZOOM_OUT_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * 오므리기로 넓힌 구간. 손가락 가운데 시각(tc)을 제자리에 두고 양쪽을 k배로 늘린다.
 * 지금(now) 뒤로는 자료가 없으므로 끝이 now를 넘으면 그만큼 앞으로 민다.
 * @returns [min, max] (ms)
 */

function widenRange(min, max, tc, k, now) {
  const span = Math.min((max - min) * k, MAX_ZOOM_OUT_MS);
  const ratio = (max - min) > 0 ? (tc - min) / (max - min) : 0.5;
  let nMin = tc - span * ratio;
  let nMax = nMin + span;
  if (nMax > now) {
    nMax = Math.max(now, max);   // 이미 now를 넘긴 구간을 보고 있었다면 그 끝은 지킨다
    nMin = nMax - span;
  }
  return [nMin, nMax];
}

/* mmV 값은 ℃와 자릿수가 달라서 한 축에 같이 그리면 한쪽이 납작해진다.
   그래서 축을 단위별로 둘 둔다 — 0번이 왼쪽(mmV = O2), 1번이 오른쪽(℃ = 1~7존).
   1~7존 선은 모두 오른쪽 축 하나를 같이 쓰고, O2는 왼쪽 축을 쓴다. */
const AXIS_BY_UNIT = { mmV: 0, '℃': 1 };

/* y축 범위를 계기 범위로 고정한다. Highcharts에 맡기면 값의 최소·최대에 맞춰 축이
   늘었다 줄었다 하는데, 그러면 같은 온도가 조회 구간마다 다른 높이에 그려져서
   눈으로 비교가 안 된다. 계기판처럼 눈금이 항상 같은 자리에 있어야 한다.

   눈금(ticks)도 직접 정한다. min/max만 주면 눈금 간격은 Highcharts가 차트 높이를 보고
   고르는데, 그러면 태블릿과 PC에서 눈금이 다르게 찍히고, 고른 간격이 범위를 딱 나누지
   못하면 축 끝이 다음 눈금까지 늘어난다(endOnTick — 600~1200이 600~1250이 되는 식).
   눈금 위치를 박아 두고 끝을 늘리지 않게 해서 어느 화면에서나 같은 축이 되게 한다. */
const AXIS_RANGE = {
  mmV: { min: 0, max: 2000, step: 400 },     // O2 (왼쪽)
  '℃': { min: 0, max: 1000, step: 200 },     // 1~7존 온도 (오른쪽)
};

/** min~max를 step 간격으로 — [0, 400, …, 2000] */
const axisTicks = ({ min, max, step }) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);

/* ── 선별 y축 범위 ─────────────────────────────────────────────────────────
   선마다 "그 선을 볼 때의 축 범위"를 둔다(ez_scada.tb_temp_tag의 trend_min / trend_max,
   모든 기기 공통). 평소에는 축이 기본 범위(위 AXIS_RANGE)다. 오른쪽 판에서 선 이름을
   누르면 그 선 단위 쪽 축 전체가 그 선의 범위로 바뀌고, 그 축에 붙은 선이 모두 새 범위로
   다시 그려진다 — 예: 1ZONE(100~130)을 누르면 오른쪽 축이 100~130이 되어 1ZONE은 가운데쯤,
   다른 존은 축 밖으로 벗어난다. 다시 누르면 기본 범위로 돌아온다.
   범위를 안 정한 선(NULL)을 누르면 기본 범위 그대로다(축 색만 바뀐다). */

/**
 * 고른 선의 눈금 — 양끝(min, max)에 1·2·2.5·5 단위의 반듯한 숫자를 사이사이 넣는다.
 * 100~1000 → [100, 200, 400, 600, 800, 1000]. 간격 다섯 칸 안팎이 되게 고른다.
 * Highcharts에 맡기면 차트 높이에 따라 눈금이 달라지고 끝이 늘어나므로(AXIS_RANGE 참고)
 * 여기서 직접 정한다. 끝 눈금과 너무 붙은 중간 눈금(간격의 절반 미만)은 빼서 글자가 겹치지 않게 한다.
 */
const niceTicks = (min, max) => {
  const raw = (max - min) / 5;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const ticks = [min];
  for (let v = Math.ceil(min / step) * step; v < max; v += step) {
    if (v - min >= step / 2 && max - v >= step / 2) ticks.push(Math.round(v * 1e6) / 1e6);
  }
  ticks.push(max);
  return ticks;
};

/** 'zone1_pv' → 'zone1Pv' — tb_temp_tag.col_name을 VALUE_ROWS의 key(스냅샷 응답 필드명)로 */
const colToKey = (col) => String(col ?? '').replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());

/** 선 하나의 단위별 기본 범위 */
const defaultRangeOf = (row) => {
  const r = AXIS_RANGE[row.unit] ?? AXIS_RANGE['℃'];
  return { min: r.min, max: r.max };
};

/** 서버 행 → { tempId, min, max }. 범위가 비었거나 이상하면(최소 ≥ 최대) min/max는 null — 기본 범위를 쓴다. */
const toRange = (r) => {
  const min = r.trendMin == null || r.trendMin === '' ? NaN : Number(r.trendMin);
  const max = r.trendMax == null || r.trendMax === '' ? NaN : Number(r.trendMax);
  const ok = Number.isFinite(min) && Number.isFinite(max) && min < max;
  return { tempId: r.tempId, min: ok ? min : null, max: ok ? max : null };
};

/* 범위 목록을 다시 받는 주기 — 다른 기기에서 바꾼 범위가 이만큼 안에 따라온다.
   자동갱신(데이터)과 같은 30초로 둔다. */
const RANGE_POLL_MS = 30000;

/* 서버 응답 한 행을 차트가 먹는 형태로 바꾼다.
   Highcharts는 x에 숫자 타임스탬프를 원하고, 값도 숫자여야 한다 —
   자바가 record_time을 문자열로, DOUBLE 값을 문자열로 주기 때문에 여기서 바꾼다.

   시각 문자열은 두 가지 형태로 올 수 있다:
     '2026-09-10 15:56:30'            (SQL에서 DATE_FORMAT 한 경우)
     '2026-09-10T15:56:30.000+00:00'  (datetime을 그대로 준 경우)
   앞의 형태는 공백을 T로 바꿔야 브라우저가 로컬 시각으로 파싱한다. */
function toChartRow(row) {
  const raw = String(row.recordTime ?? '');
  const t = new Date(raw.includes('T') ? raw : raw.replace(' ', 'T')).getTime();
  if (!Number.isFinite(t)) return null;

  const out = { t };
  VALUE_ROWS.forEach((r) => {
    const v = row[r.key];
    // 값이 없으면 null로 둔다 — 0으로 그리면 그 시각에 온도가 0이었던 것처럼 보인다
    const n = v == null || v === '' ? null : Number(v);
    out[r.key] = Number.isFinite(n) ? n : null;
  });
  return out;
}

/* 메모 한 건 → 차트에 얹을 카드 하나. 시각을 못 읽으면 null(호출부에서 버린다).

   필드 이름이 tc_로 시작하는 건 예전부터 쓰던 tb_temp_memo를 그대로 쓰기 때문이다.
   tc_regtime=시각, tc_name=제목, tc_desc=내용, tc_cnt=PK. */
function toMemoPoint(memo) {
  const raw = String(memo.tcRegtime ?? '');
  const t = new Date(raw.includes('T') ? raw : raw.replace(' ', 'T')).getTime();
  if (!Number.isFinite(t)) return null;
  return { x: t, memo };
}

function toMemoPoints(list) {
  return (list ?? []).map(toMemoPoint).filter(Boolean);
}

/* 엑셀로 내보낼 열. 첫 칸은 시각이고 나머지는 화면의 선들과 같은 순서다.

   단위를 제목에 붙인다(1ZONE(℃), O2(mmV)) — 파일만 따로 열었을 때 숫자가 뭔지
   알 수 있어야 한다. 화면에는 오른쪽 판에 단위가 따로 있어서 필요 없던 것이다.

   오른쪽 토글로 끈 선은 빼고 내보낸다 — 화면에서 본 것과 파일이 같아야 한다
   (경보이력·로그에서 검색칸으로 좁힌 결과만 내보내는 것과 같은 규칙이다).
   첫 칸 제목('시각')만 언어를 따른다 — 선 이름(1ZONE, O2)과 단위는 두 언어가 같다. */
const excelCols = (hidden, timeTitle) => [
  { title: timeTitle, value: (r) => format(new Date(r.t), QUERY_FORMAT) },
  ...VALUE_ROWS
    .filter((r) => !hidden[r.key])
    .map((r) => ({ title: `${rowLabel(r)}(${r.unit})`, field: r.key })),
];

/* 카드 한 장의 크기. 자리를 겹치지 않게 미리 계산해야 해서 CSS가 아니라 여기서 정한다
   (CSS에서 크기를 바꾸면 겹침 계산이 어긋나므로 .tr-memo-card와 같이 맞춰 둘 것). */
const CARD_W = 150;
const CARD_H = 46;
const CARD_GAP = 4;

export default function TrendPage() {
  const { t, i18n } = useTranslation('trend');
  const calLocale = useCalLocale();
  const [start, setStart] = useState(() => subHours(new Date(), DEFAULT_HOURS));
  const [end, setEnd] = useState(() => new Date());

  /* 빠른 버튼으로 잡은 구간이면 그 시간을, 직접 고른 구간이면 null.
     어느 버튼이 눌린 상태인지 표시하는 데만 쓴다. */
  const [quick, setQuick] = useState(DEFAULT_HOURS);

  const [error, setError] = useState('');

  /* 차트 칸의 실제 높이. Highcharts가 컨테이너 높이를 스스로 읽게 두면
     (chart.height 미지정 + 컨테이너 height: 100%) 처음 잰 값에 머물러 칸을 다 못 쓴다.
     여기서 재서 chart.height로 직접 넘기면 .highcharts-background가 칸과 같아진다. */
  const chartBoxRef = useRef(null);
  const [chartH, setChartH] = useState(0);

  useEffect(() => {
    const el = chartBoxRef.current;
    if (!el) return undefined;

    const ro = new ResizeObserver(([entry]) => {
      const h = entry.contentRect.height;
      // 1px 미만 차이는 무시 — 소수점 흔들림으로 차트를 다시 그리지 않게 한다
      setChartH((prev) => (Math.abs(prev - h) < 1 ? prev : h));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* 오른쪽 판의 토글로 감춘 선들. { key: true } 형태로, 여기 있는 선만 안 그린다.
     선을 지우는 게 아니라 감추기만 하므로 다시 켜면 그대로 돌아온다. */
  const [hidden, setHidden] = useState({});

  const toggleSeries = (key) => {
    setHidden((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  /* 오른쪽 판 맨 위 [전체 선택]·[전체 해제] — 모든 선을 한 번에 켜고 끈다. 끄기도 감추기일 뿐이다. */
  const showAllSeries = () => setHidden({});
  const hideAllSeries = () => setHidden(Object.fromEntries(VALUE_ROWS.map((r) => [r.key, true])));

  /* 선별 y축 범위 — { key: { tempId, min, max } }. 못 받은 동안은 빈 객체라 모두 기본 범위로 그린다.
     열 때 받고, 30초마다 다시 받는다(다른 기기에서 바꾼 범위가 따라오게). 30초 조회는
     autoPoll이라 접근 로그에 안 남는다. 실패하면 마지막으로 받은 값을 그대로 둔다. */
  const [ranges, setRanges] = useState({});
  const [rangeModal, setRangeModal] = useState(null);   // 범위를 고칠 VALUE_ROWS 한 줄

  const loadRanges = (autoPoll = false) => getTrendRangeList({ autoPoll })
    .then((res) => {
      const next = {};
      (res.data ?? []).forEach((r) => { next[colToKey(r.colName)] = toRange(r); });
      setRanges(next);
    })
    .catch(() => {});

  useEffect(() => {
    loadRanges();
    const timer = setInterval(() => loadRanges(true), RANGE_POLL_MS);
    return () => clearInterval(timer);
    // 열 때 1회 + 타이머 — loadRanges는 state setter만 쓴다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 선 하나의 지금 범위 — { min, max, custom(저장된 범위인지) } */
  const rangeOf = (row) => {
    const r = ranges[row.key];
    if (r && r.min != null) return { min: r.min, max: r.max, custom: true };
    return { ...defaultRangeOf(row), custom: false };
  };

  /* 누른 선 — 오른쪽 판에서 선 이름을 누르면 그 선 단위 쪽 축(O2는 왼쪽, 1~7존은 오른쪽)이
     그 선의 범위·색으로 바뀌고, 그 축을 쓰는 선이 모두 새 범위로 다시 그려진다.
     같은 이름을 다시 누르면 기본 범위로 돌아온다. 보는 방법일 뿐이라 기기마다 따로이고
     저장하지 않는다 — 조회 권한으로도 된다. */
  const [focusKey, setFocusKey] = useState(null);
  const toggleFocus = (key) => setFocusKey((prev) => (prev === key ? null : key));

  /** 단위별 축 하나의 설정 — 누른 선이 그 단위면 그 선의 범위·색, 아니면 기본 범위 */
  const scaleAxis = (unit) => {
    const row = VALUE_ROWS.find((r) => r.key === focusKey && r.unit === unit);
    const base = AXIS_RANGE[unit];
    const rg = row ? rangeOf(row) : base;
    const color = row ? row.color : AX_TEXT;
    return {
      title: { text: row ? `${rowLabel(row)} (${unit})` : unit, style: { fontSize: '11px', color, fontWeight: row ? '700' : 'normal' } },
      min: rg.min,
      max: rg.max,
      /* 고른 선이 기본 범위면 기준 눈금과 같은 눈금을 쓴다(색만 바뀐다) —
         범위가 같은데 눈금 간격만 달라지면 눌렀을 때 괜히 다른 축처럼 보인다. */
      tickPositions: row && (rg.min !== base.min || rg.max !== base.max)
        ? niceTicks(rg.min, rg.max)
        : axisTicks(base),
      startOnTick: false,
      endOnTick: false,
      labels: { style: { fontSize: '11px', color } },
    };
  };

  /* 범위 수정은 트렌드 "제어" 권한이 있어야 한다. 화면 자체는 잠그지 않으므로
     (scadaMenu의 lockScreen: false) 여기서 직접 막는다. */
  const { canControl } = useAuth();
  const canEditRange = canControl('trend');

  // 조회한 구간. 조회 버튼을 눌러야 그래프가 바뀌도록 입력값과 분리해 둔다.
  const [range, setRange] = useState(() => ({
    start: subHours(new Date(), DEFAULT_HOURS),
    end: new Date(),
  }));

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);

  /* 자동갱신 — 켜져 있으면 30초마다 구간을 지금까지 밀어서 다시 조회한다.
     화면에 들어오면 켜진 채로 시작한다(기본 구간이 '최근 24시간'이라 그대로 따라간다).

     ref를 같이 두는 이유는 아래 조회 effect에서 이 값을 읽어야 하는데, 의존성에
     following을 넣으면 켜고 끌 때마다 조회가 한 번씩 더 나가기 때문이다.
     state는 화면 표시용, ref는 타이머 판단용이다. */
  const [following, setFollowing] = useState(true);
  const followingRef = useRef(true);

  /* 다음 갱신 타이머. 끌 때 지워야 해서 들고 있는다 —
     ref만 false로 바꾸면 이미 걸린 타이머는 그대로 살아서 한 번 더 갱신된다. */
  const followTimerRef = useRef();

  /* 이번 조회를 자동갱신이 걸었는지. 자동갱신이면 '조회 중' 표시를 띄우지 않는다.
     띄우면 엑셀·저장 버튼이 disabled가 되면서 30초마다 흐려졌다 돌아와, 아무도
     누르지 않았는데 화면이 깜빡인다. 자동갱신은 뒤에서 도는 것이라 그동안
     버튼을 잠글 이유도 없다 — 받아 둔 값으로 내려받는 것은 그대로 된다. */
  const autoQueryRef = useRef(false);

  /* 구간을 '최근 24시간'으로 맞춘다. 켤 때와 30초마다 밀 때 둘 다 이걸 쓴다.

     보고 있던 구간의 길이를 물려받던 때가 있었는데, 그러면 무엇이 나올지 예측할 수가
     없었다 — 2시간을 조회하고 켜면 2시간, 자동갱신이 돌던 중에 날짜칸을 만지다 켜면
     엉뚱한 길이가 되었다. 자동갱신은 "지금 돌아가는 상황을 본다"는 뜻이라 길이를
     고정해 두는 편이 낫다.

     입력칸(start/end)과 빠른 버튼 표시(quick)도 같이 맞춘다. range만 밀면 왼쪽 위에
     적힌 기간은 그대로인데 차트만 움직여서, 지금 무엇을 보고 있는지가 화면에서 어긋난다. */
  const followNow = () => {
    const now = new Date();
    const from = subHours(now, DEFAULT_HOURS);
    autoQueryRef.current = true;
    setStart(from);
    setEnd(now);
    setQuick(DEFAULT_HOURS);
    setRange({ start: from, end: now });
  };

  /* 자동갱신을 끈다. ref를 state보다 먼저 바꾸는 것은, 이 뒤에 setRange가 이어질 때
     조회 effect가 곧바로 새 값을 보게 하기 위함이다(state는 다음 렌더에나 반영된다). */
  const stopFollow = () => {
    followingRef.current = false;
    clearTimeout(followTimerRef.current);
    setFollowing(false);
  };

  /* ── 그래프에서 끌어 고른 구간 조회 + 한 단계씩 되돌리기 (2026-12-07 사용자 지정) ──
     마우스 드래그(PC)나 두 손가락 핀치(태블릿)로 고른 구간을 서버에 다시 조회한다.
     화면 안에서 늘리기만 하지 않는 이유: 입력칸·엑셀·트렌드 저장·메모가 모두
     '지금 보이는 구간'과 맞아야 해서 조회 버튼과 같은 길(range)을 탄다.
     손가락 하나는 예전처럼 그 시각의 값(툴팁)을 본다 — Highcharts의 followTouchMove.

     zoomHistory는 끌기 직전의 상태를 쌓은 것이다. [이전 범위]를 누르면 하나씩 꺼내
     그 구간으로 돌아가고, 그때 자동갱신이 켜져 있었으면 다시 켠다.
     조회·빠른 버튼·자동갱신 버튼으로 구간을 직접 정하면 비운다 — 그 뒤에 되돌리면
     사람이 정한 구간을 건너뛰어 엉뚱한 곳으로 간다. */
  const [zoomHistory, setZoomHistory] = useState([]);

  /* 끌어 고른 min~max(ms)로 조회한다. 좁으면(MIN_SELECT_MS) 무시하고 false.
     차트 옵션(useMemo) 안의 이벤트가 부르므로 ref로 늘 최신 함수를 가리키게 한다 —
     옵션에 직접 넣으면 처음 만들 때의 range·quick에 갇힌다. */
  const zoomToRef = useRef(null);
  zoomToRef.current = (min, max) => {
    if (!(max - min >= MIN_SELECT_MS)) return false;
    // 초 단위로 맞춘다 — 조회는 초까지만 보낸다(QUERY_FORMAT)
    const s = new Date(Math.floor(min / 1000) * 1000);
    const e = new Date(Math.ceil(max / 1000) * 1000);
    /* 끌기 직전 상태를 여기서 잡는다. setZoomHistory의 함수 안에서 읽으면 그 함수는 다음 렌더에
       돌아서, 바로 아래 stopFollow가 내린 followingRef(false)를 읽게 된다 — 그러면 끝까지
       되돌려도 자동갱신이 다시 켜지지 않는다(시험에서 실제로 그랬다). */
    const before = {
      start: range.start, end: range.end, quick, following: followingRef.current,
    };
    setZoomHistory((h) => [...h, before]);
    stopFollow();
    autoQueryRef.current = false;   // 사람이 한 조회라 '조회 중'을 띄운다
    setStart(s);
    setEnd(e);
    setQuick(null);
    setError('');
    setRange({ start: s, end: e });
    return true;
  };

  const goBackRange = () => {
    const prev = zoomHistory[zoomHistory.length - 1];
    if (!prev) return;
    setZoomHistory((h) => h.slice(0, -1));
    setError('');
    if (prev.following) {
      // 자동갱신 중에 끌었던 것 — 다시 켜고 최근 24시간으로(자동갱신 버튼을 켠 것과 같다)
      followingRef.current = true;
      setFollowing(true);
      followNow();
      return;
    }
    stopFollow();
    autoQueryRef.current = false;
    setStart(prev.start);
    setEnd(prev.end);
    setQuick(prev.quick);
    setRange({ start: prev.start, end: prev.end });
  };

  const toggleFollow = () => {
    setZoomHistory([]);
    if (following) {
      stopFollow();
      return;
    }
    followingRef.current = true;
    setFollowing(true);
    // 켜는 순간 최근 24시간으로 맞춘다 — 첫 갱신을 30초나 기다리지 않게 한다
    followNow();
  };

  /* 메모. memoSeq는 저장·삭제 뒤 같은 구간을 다시 부르기 위한 방아쇠다 —
     range는 그대로인데 목록만 새로 받아야 하므로 의존성 하나를 더 둔다. */
  const [memos, setMemos] = useState([]);
  const [memoSeq, setMemoSeq] = useState(0);
  const [memoNote, setMemoNote] = useState('');
  /* 모달 상태. null이면 닫힘, {}이면 추가, { memo }면 수정. */
  const [memoModal, setMemoModal] = useState(null);

  /** 우측 판에 띄울 값 — 조회 구간의 마지막 스냅샷. 없으면 undefined. */
  const lastRow = rows.length ? rows[rows.length - 1] : undefined;

  /* 조회한 구간이 바뀔 때만 서버에 묻는다. 날짜 입력칸을 만지는 것으로는 안 나간다 —
     range는 조회 버튼을 눌러야 바뀌기 때문이다(입력값 start/end와 분리해 둔 이유).

     자동갱신도 이 effect를 그대로 탄다 — 30초 뒤 range를 밀면 여기가 다시 돌면서
     조회한다. 따로 조회하는 길을 두지 않는 이유는 그러면 같은 요청이 두 군데에서
     나가게 되고, 응답 처리도 둘로 갈리기 때문이다. */
  useEffect(() => {
    let alive = true;
    // 자동갱신이 건 조회면 표시를 띄우지 않는다(위 autoQueryRef 주석 참고)
    if (!autoQueryRef.current) setLoading(true);

    getTrend({
      startTime: format(range.start, QUERY_FORMAT),
      endTime: format(range.end, QUERY_FORMAT),
      /* 자동갱신이 건 조회면 백엔드가 접근 로그에 남기지 않는다. autoQueryRef는 이 조회를
         누가 걸었는지를 이미 들고 있다('조회 중' 표시를 가르는 데 쓰고 있다) — 조회 버튼과
         빠른 버튼은 이 값을 false로 두므로 사람이 한 조회는 그대로 남는다.
         axios는 값이 undefined인 params를 보내지 않아서 평소에는 붙지 않는다. */
      autoPoll: autoQueryRef.current ? 1 : undefined,
    })
      .then((res) => {
        if (!alive) return;
        // 시각을 못 읽은 행은 버린다(toChartRow가 null을 준다) — 차트가 깨지는 것보다 낫다
        setRows((res.data ?? []).map(toChartRow).filter(Boolean));
        setError('');
      })
      .catch((e) => {
        if (!alive) return;
        setRows([]);
        setError(e.response?.data?.message ?? t('loadFailed'));
      })
      .finally(() => {
        if (!alive) return;
        setLoading(false);

        /* 다음 갱신은 setInterval이 아니라 응답을 받은 뒤에 건다 — 조회가 주기보다
           느려지면 요청이 겹쳐 쌓인다. 24시간 구간은 응답이 600KB를 넘어서,
           태블릿처럼 받고 그리는 데 오래 걸리는 기기에서 실제로 겹칠 수 있다.

           실패해도 똑같이 건다. 한 번 못 받았다고 자동갱신이 꺼지면, 잠깐 끊겼다
           돌아왔을 때 화면이 멈춘 채로 남는다. */
        if (followingRef.current) {
          followTimerRef.current = setTimeout(followNow, FOLLOW_MS);
        }
      });

    return () => { alive = false; clearTimeout(followTimerRef.current); };
    // followNow는 매 렌더 새로 만들어지지만 하는 일이 같아서 의존성에 넣지 않는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range]);

  /* 메모도 같은 구간으로 부른다. 값 조회와 따로 두는 이유:
     메모를 못 받아도 그래프는 그려야 하고(에러줄을 차지하지 않는다),
     저장·삭제 뒤에는 메모만 다시 받으면 되기 때문이다. */
  useEffect(() => {
    let alive = true;

    getTrendMemoList({
      startTime: format(range.start, QUERY_FORMAT),
      endTime: format(range.end, QUERY_FORMAT),
      // 값 조회와 같은 기준으로 가른다 — 자동갱신이 30초마다 둘을 함께 부른다
      autoPoll: autoQueryRef.current ? 1 : undefined,
    })
      .then((res) => {
        if (!alive) return;
        setMemos(toMemoPoints(res.data));
        setMemoNote('');
      })
      .catch(() => {
        if (!alive) return;
        setMemos([]);
        setMemoNote(t('memoLoadFailed'));
      });

    return () => { alive = false; };
    // t는 실패 문구에만 쓴다 — 언어를 바꿨다고 메모를 다시 받을 일은 아니다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, memoSeq]);

  /* 구간을 직접 정하면 자동갱신을 끈다(조회·빠른 버튼 둘 다).
     지난 구간을 들여다보는 중에 30초마다 지금으로 끌려가면 볼 수가 없다.
     다시 따라가려면 자동갱신 버튼을 누르면 된다. */
  const search = (s, e) => {
    if (!s || !e) {
      setError(t('needBoth'));
      return;
    }
    if (s >= e) {
      setError(t('common:list.startAfterEnd'));
      return;
    }
    stopFollow();
    setZoomHistory([]);
    autoQueryRef.current = false;   // 사람이 누른 조회라 '조회 중'을 띄운다
    setError('');
    setRange({ start: s, end: e });
  };

  const applyQuick = (hours) => {
    const now = new Date();
    const from = subHours(now, hours);
    stopFollow();
    setZoomHistory([]);
    autoQueryRef.current = false;   // 사람이 누른 조회라 '조회 중'을 띄운다
    setStart(from);
    setEnd(now);
    setQuick(hours);
    setError('');
    setRange({ start: from, end: now });
  };

  /* 엑셀 받기 — 조회한 구간의 스냅샷을 그대로 내보낸다. 차트를 그리는 데 쓴 rows가
     곧 그 구간이라 따로 서버에 묻지 않는다.

     파일 이름에 구간을 넣는다. 트랜드는 표와 달리 '언제 받았나'보다 '언제 것인가'가
     중요해서, 받은 시각만 적어두면 나중에 파일만 보고는 못 알아본다. */
  /* 서버 사본 — [엑셀 받기]·[트렌드 저장]은 누른 PC로 내려받고, 같은 파일을 서버 PC의
     D:\온도데이터 아래 폴더에도 한 부 남긴다(TrendFileStorage). 내려받기가 먼저 끝나 있으므로
     여기서 실패해도 사용자가 받은 파일은 멀쩡하다 — 안내만 띄운다. */
  const [saveNote, setSaveNote] = useState(null);   // { ok, text } | null
  const saveNoteTimer = useRef(null);
  useEffect(() => () => clearTimeout(saveNoteTimer.current), []);

  const showSaveNote = (ok, text) => {
    clearTimeout(saveNoteTimer.current);
    setSaveNote({ ok, text });
    saveNoteTimer.current = setTimeout(() => setSaveNote(null), ok ? SAVE_NOTE_MS : SAVE_FAIL_NOTE_MS);
  };

  const copyToServer = async (kind, blob, fileName) => {
    try {
      const res = await saveTrendFile(kind, blob, fileName);
      showSaveNote(true, t('serverSaved', { name: res.data ?? fileName }));
    } catch (e) {
      showSaveNote(false, t('serverSaveFailed', { reason: e.response?.data?.message ?? e.message ?? '' }));
    }
  };

  const handleDownload = async () => {
    const span = `${format(range.start, FILE_FORMAT)}-${format(range.end, FILE_FORMAT)}`;
    const file = await downloadRowsXlsx(excelCols(hidden, t('excelTime')), rows, `트렌드_${span}`, span);
    await copyToServer('excel', file.blob, file.fileName);
  };

  /* 선을 전부 꺼 두면 시각만 남은 파일이 나온다 — 그건 받을 이유가 없으므로 막는다.
     한 줄도 안 남는 파일이 떨어지면 고장인지 내가 끈 건지 알 수 없다. */
  const shownCount = VALUE_ROWS.filter((r) => !hidden[r.key]).length;

  /* 지금 보고 있는 그래프를 그림 파일로 저장한다. 브라우저가 직접 그린다
     (offline-exporting) — Highcharts 외부 서버(export.highcharts.com)로는 나가지 않는다.
     다 그린 그림은 누른 PC로 내려받고, 같은 그림을 우리 백엔드에도 한 부 보낸다(copyToServer).

     메모 카드는 담기지 않는다. 카드는 차트 위에 얹은 HTML이고 내보내기는 차트의 SVG만
     그리기 때문이다. 메모 시각의 점선 세로줄은 차트가 그린 것이라 그대로 남는다. */
  const handleCapture = () => {
    const chart = chartRef.current;
    if (!chart) return;

    const span = `${format(range.start, FILE_FORMAT)}-${format(range.end, FILE_FORMAT)}`;

    /* 서버 사본 — Highcharts는 내려받기 직전에 완성된 SVG를 실어 downloadSVG 이벤트를 낸다.
       거기서 같은 SVG를 받아 PNG로 그려 서버로 보낸다. 내려받기 자체는 Highcharts가 원래대로
       한다(막지 않는다). 리스너는 한 번 쓰고 바로 뗀다 — 다음 저장에 겹쳐 붙지 않게. */
    const off = Highcharts.addEvent(Highcharts.Exporting, 'downloadSVG', (e) => {
      off();
      svgToPngBlob(e.svg, e.exportingOptions?.scale || 1)
        .then((blob) => copyToServer('image', blob, `트렌드_${span}.png`))
        .catch((err) => showSaveNote(false, t('serverSaveFailed', { reason: err.message })));
    });

    /* 내보내기가 끝나면(실패해서 이벤트가 안 왔더라도) 리스너를 뗀다 — 남아 있으면 다음 저장에서
       두 번 불린다. 이벤트는 exportChartLocal 안에서 기다려 처리되므로 끝난 뒤 떼도 늦지 않다. */
    Promise.resolve(chart.exportChartLocal(
      {
        type: 'image/png',
        filename: `트렌드_${span}`,
        /* 내보내기는 화면 밖에 차트를 새로 그린다. 거기엔 폭을 정해 주는 컨테이너가
           없어서, 안 넘기면 Highcharts 기본값(600px)으로 쪼그라든다 — 화면에서는
           폭을 컨테이너(width: 100%)에서 받아 쓰기 때문에 이 값이 없다.
           지금 그려져 있는 크기를 그대로 넘겨 화면과 같은 비율로 뽑는다. */
        sourceWidth: chart.chartWidth,
        sourceHeight: chart.chartHeight,
      },
      {
        /* 화면에서는 배경을 투명으로 두고 페이지의 어두운 바탕이 비치게 했는데,
           그림 파일은 혼자 다니므로 자기 배경을 갖고 있어야 한다. 투명한 채로
           문서에 붙이면 밝은 종이 위에 밝은 글자가 얹혀 안 보인다. */
        chart: { backgroundColor: '#131a2a' },
        /* 화면에는 조회 구간이 조회줄에 적혀 있지만 그림에는 아무 단서가 없다.
           나중에 파일만 보고도 언제 것인지 알 수 있게 제목으로 박아 둔다. */
        title: {
          text: `${format(range.start, TIME_FORMAT)} ~ ${format(range.end, TIME_FORMAT)}`,
          style: { color: INK, fontSize: '13px' },
        },
      },
    )).finally(off);
  };

  /* 달력 팝업의 생김새는 경보이력 화면에서 만든 HMI 테마(.ah-cal)를 그대로 쓴다.
     모든 CSS가 한 파일로 번들되므로 클래스만 지정하면 적용된다. */
  const calProps = {
    // locale·timeCaption·dateFormatCalendar(달력 제목 '2026년 9월') — 지금 언어대로
    ...calLocale,
    dateFormat: TIME_FORMAT,
    showTimeSelect: true,
    // 1분 단위 — 경보이력·로그 화면과 같게 맞춘다(10분 단위면 원하는 시각을 못 고른다)
    timeIntervals: 1,
    /* 연·월을 골라 뛸 수 있게 한다 — 화살표만 있으면 2년 전으로 가려고 24번 눌러야 한다.
       'select'는 OS 기본 드롭다운이라 자리를 덜 먹고 터치로도 고르기 쉽다. */
    showMonthDropdown: true,
    showYearDropdown: true,
    dropdownMode: 'select',
    className: 'ah-date',
    calendarClassName: 'ah-cal',
    popperClassName: 'ah-cal-pop',
    /* 팝업은 항상 입력칸 아래로. preventOverflow를 켜면 위로 뒤집혀 제목바를 덮는다.
       왼쪽이 잘리던 건 조회줄 자체를 안쪽으로 들여놓아(.tr-toolbar padding) 해결한다. */
    popperPlacement: 'bottom-start',
  };

  /* Highcharts 옵션. rows나 hidden이 바뀔 때만 다시 만든다 — 매 렌더 새 객체를
     넘기면 차트를 통째로 다시 그린다.

     선을 껐다 켜는 건 오른쪽 판의 토글이 맡는다. 범례는 끈다 — 둘 다 켜 두면
     Highcharts가 자기 상태로 토글해 버려서 판의 토글과 어긋난다.
     가로축 눈금 형식(구간이 길면 날짜까지)은 Highcharts가 알아서 골라 준다. */
  const chartOptions = useMemo(() => ({
    chart: {
      type: 'line',
      backgroundColor: 'transparent',
      // 잰 칸 높이를 그대로 쓴다. 0(아직 못 잼)이면 null로 넘겨 Highcharts 기본값에 맡긴다.
      height: chartH || null,
      // 화면 전체 글꼴(맑은 고딕)을 그대로 쓴다. 기본값은 한글이 어색하게 나온다.
      style: { fontFamily: 'inherit' },
      /* 위·아래 여백을 최소로 — 그림판이 칸을 상하로 꽉 쓰게 한다.
         [위, 오른쪽, 아래, 왼쪽] */
      spacing: [6, 16, 2, 2],
      animation: false,
      /* 가로로 끌어 구간 고르기(마우스) / 두 손가락 벌리기(터치) — 2026-12-07 사용자 지정.
         손가락 하나는 그대로 툴팁(그 시각의 값)이다: pinchType이 있어도 손가락 하나는
         followTouchMove(기본 켜짐)가 먼저라 고르기가 되지 않는다(Highcharts Pointer.pinch).
         고른 구간은 화면에서 늘리지 않고 zoomToRef로 다시 조회한다 — 아래 selection이
         false를 돌려 Highcharts 자체 확대를 막는다. 핀치는 selection을 내지 않아서
         손을 뗄 때(HighchartsReact callback의 touchend) 따로 받는다. */
      zooming: { type: 'x', pinchType: 'x' },
      selectionMarkerFill: 'rgba(94, 183, 255, .22)',
      events: {
        selection(e) {
          const ax = e.xAxis?.[0];
          if (ax) zoomToRef.current?.(ax.min, ax.max);
          return false;
        },
      },
    },
    title: { text: null },
    // 우측 하단 highcharts.com 표시 제거
    credits: { enabled: false },

    /* 내보내기는 우리 버튼으로만 한다 — enabled: false는 차트 오른쪽 위에 붙는
       햄버거 메뉴를 감추는 것이고, 기능 자체는 살아 있어 exportChartLocal을 부를 수 있다.

       fallbackToExportServer: false가 중요하다. 브라우저에서 그리다 실패하면
       Highcharts가 기본적으로 차트를 export.highcharts.com으로 보내 버린다.
       폐쇄망이라 실패할 뿐 아니라, 설비 데이터가 바깥으로 나가서는 안 된다.
       막아 두면 조용히 나가는 대신 error 콜백으로 떨어진다. */
    exporting: {
      enabled: false,
      fallbackToExportServer: false,
    },
    // 서버가 준 시각을 그대로 현지 시각으로 읽는다(끄면 UTC로 해석해 9시간 밀린다).
    time: { useUTC: false },
    /* x축에서 날짜가 바뀌는 눈금의 월·일 표기("10월 6일" / "6 Oct")를 화면 언어로.
       정하지 않으면 브라우저 언어를 따라가서, 영어 화면인데 한글 날짜가 섞이거나 반대가 된다. */
    lang: { locale: i18n.language === 'en' ? 'en-US' : 'ko-KR' },

    /* x축을 조회 구간에 못박는다.
       안 박으면 하이차트가 '값이 있는 구간'에만 축을 맞춘다. 그러면 24시간을 조회해도
       기록이 30분치뿐일 때 그 30분이 화면 전체로 늘어나서, 24시간을 조회한 티가 나지
       않고 시간이 어긋난 것처럼 보인다. 실제로 그렇게 오해한 적이 있다.
       못박아 두면 기록이 없는 구간은 빈 채로 남아 "그때는 수집이 멈춰 있었다"가 보인다.

       range(입력칸이 아니라 조회 버튼을 눌러 확정된 구간)를 쓴다 — start/end를 쓰면
       날짜만 고치고 조회를 안 눌러도 축이 먼저 움직인다. */
    xAxis: {
      type: 'datetime',
      min: range.start.getTime(),
      max: range.end.getTime(),
      lineColor: AX_LINE,
      tickColor: AX_LINE,
      labels: { style: { fontSize: '11px', color: AX_TEXT } },
      /* 시각은 언어와 상관없이 24시간제(15:00)로 박는다. 맡겨 두면 lang.locale을 따라
         영어는 "03:00 PM", 한국어는 "오후 03:00"이 된다 — 공정 화면에서 오전·오후를 읽게 할
         이유가 없다. 날짜(날이 바뀌는 눈금)는 Highcharts 기본값 그대로 언어를 따른다
         ("10월 6일" / "Oct 6") — day·week·month는 건드리지 않는다.

         문자열이 아니라 { main } 꼴로 준다 — 기본값이 객체라 문자열로 덮으면 같이 있던
         설정이 날아간다. */
      dateTimeLabelFormats: {
        millisecond: { main: '%H:%M:%S' },
        second: { main: '%H:%M:%S' },
        minute: { main: '%H:%M' },
        hour: { main: '%H:%M' },
      },
      /* 메모 시각에 옅은 세로선. 카드는 겹치면 아랫줄로 내려가므로 카드 자리만으로는
         정확한 시각을 알 수 없다 — 이 선이 카드와 그 시각의 값을 이어 준다. */
      plotLines: memos.map((m) => ({
        value: m.x,
        color: 'rgba(94, 183, 255, .45)',
        dashStyle: 'Dash',
        width: 1,
        zIndex: 2,
      })),
    },
    /* 축 둘 — 0번은 왼쪽 mmV(O2), 1번은 오른쪽 ℃(1~7존).
       O2(mmV)를 온도와 같은 축에 그리면 자릿수가 달라 한쪽이 납작해진다.
       평소에는 AXIS_RANGE의 기본 범위이고, 오른쪽 판에서 선 이름을 누르면(focusKey)
       그 선 단위 쪽 축이 그 선의 범위·색으로 바뀐다 — 그 축에 붙은 선이 모두 새 범위로
       다시 그려진다(scaleAxis 참고). */
    yAxis: [
      {
        // 0번 = 왼쪽 — 평소 O2(mmV) 0~2000, 400 간격. O2를 고르면 O2 범위
        ...scaleAxis('mmV'),
        gridLineColor: GRID_LINE,
        gridLineDashStyle: 'Dash',
      },
      {
        // 1번 = 오른쪽 — 평소 존 온도(℃) 0~1000, 200 간격. 존을 고르면 그 존 범위
        ...scaleAxis('℃'),
        opposite: true,
        // 오른쪽 축 눈금선까지 그리면 왼쪽 것과 겹쳐 지저분해진다
        gridLineWidth: 0,
      },
    ],

    /* 범례도 쓰고 오른쪽 토글도 쓴다. 범례 클릭은 아래 legendItemClick에서
       Highcharts 자체 토글을 막고 우리 hidden 상태를 바꾸게 해서 둘을 한 상태로 묶었다
       (그냥 두면 Highcharts가 자기 상태로 껐다 켜서 토글과 어긋난다). */
    legend: {
      itemStyle: { fontSize: '12px', fontWeight: '600', color: INK },
      itemHiddenStyle: { color: '#5b6b80' },
      itemHoverStyle: { color: '#ffffff' },
      // 기본 20px — 태블릿에서 오른쪽 판을 넓힌 뒤 O2가 둘째 줄로 밀려서 줄였다(12/08)
      itemDistance: 12,
      margin: 6,
      padding: 0,
    },

    tooltip: {
      shared: true,
      xDateFormat: '%Y-%m-%d %H:%M:%S',
      // 선 위에 뜨는 판이라 유리(반투명)로 두면 숫자가 안 읽힌다 — 거의 불투명하게
      backgroundColor: 'rgba(10, 16, 28, .95)',
      borderColor: 'rgba(255, 255, 255, .25)',
      borderRadius: 6,
      style: { fontSize: '12px', color: INK },
    },

    plotOptions: {
      series: {
        animation: false,
        lineWidth: 1.6,
        // 200점이라 점을 찍으면 선이 안 보인다. 마우스를 올렸을 때만 표시한다.
        marker: { enabled: false, states: { hover: { enabled: true, radius: 3 } } },
        // 한 선에 마우스를 올려도 나머지를 흐리게 하지 않는다(HMI에서는 다 같이 봐야 한다).
        states: { inactive: { opacity: 1 } },
        events: {
          /* 범례를 눌러도 오른쪽 토글과 같은 상태를 건드리게 한다.
             preventDefault로 Highcharts 자체 토글을 막고 hidden만 바꾸면,
             series.visible이 다시 계산되면서 범례와 토글이 함께 움직인다.
             this가 series라서 화살표 함수를 쓰면 안 된다. */
          legendItemClick() {
            const row = VALUE_ROWS[this.index];
            if (row) toggleSeries(row.key);
            return false;
          },
        },
      },
    },

    series: VALUE_ROWS.map((r) => ({
      name: rowLabel(r),
      color: r.color,
      // 단위 쪽 축에 붙는다 — 1~7존은 모두 오른쪽 축, O2는 왼쪽 축
      yAxis: AXIS_BY_UNIT[r.unit] ?? 1,
      // 토글이 꺼진 선은 감춘다(데이터는 그대로 들고 있어 다시 켜면 즉시 보인다)
      visible: !hidden[r.key],
      // Highcharts는 [x, y] 쌍의 배열을 받는다.
      data: rows.map((d) => [d.t, d[r.key]]),
    })),
    /* range가 빠지면 조회 구간을 바꿔도 x축이 옛 구간에 머문다 —
       useMemo는 의존성이 안 바뀌면 옛 options를 그대로 돌려주기 때문이다.
       ranges(선별 y축 범위)·focusKey(누른 선)도 같은 이유로 넣는다. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, hidden, chartH, range, memos, ranges, focusKey, i18n.language]);

  /* ── 메모 카드 자리 계산 ────────────────────────────────────────────────
     메모는 Highcharts의 깃발(flags)로 그리지 않고 차트 위에 HTML 카드로 얹는다.
     깃발은 x축(그림판 바닥)에 붙박이고 글자도 한 줄뿐이라 제목·내용을 같이
     보여줄 수 없다. 카드로 두면 생김새를 CSS로 잡을 수 있고 클릭도 그냥 버튼이다.

     자리는 x축에게 물어본다(toPixels) — 조회 구간이 바뀌면 픽셀 자리도 달라지므로
     차트가 다시 그려진 뒤에 다시 잰다. HighchartsReact가 자식이라 그쪽 갱신이
     이 effect보다 먼저 끝난다(자식 effect가 부모보다 먼저 돈다). */
  const chartRef = useRef(null);
  const [memoCards, setMemoCards] = useState([]);

  useEffect(() => {
    const chart = chartRef.current;
    const ax = chart?.xAxis?.[0];
    if (!ax || memos.length === 0) {
      setMemoCards([]);
      return;
    }

    const minLeft = chart.plotLeft;
    const maxLeft = chart.plotLeft + chart.plotWidth - CARD_W;
    // 줄마다 '마지막 카드의 오른쪽 끝'. 겹치면 아랫줄로 내린다.
    const rowEnd = [];

    setMemoCards(
      memos.map((m) => {
        const px = ax.toPixels(m.x);
        if (!Number.isFinite(px)) return null;

        // 메모 시각을 가운데로. 양끝은 그림판 밖으로 나가지 않게 잡아 둔다.
        const left = Math.round(Math.min(Math.max(px - CARD_W / 2, minLeft), maxLeft));

        let row = 0;
        while (rowEnd[row] != null && left < rowEnd[row] + CARD_GAP) row += 1;
        rowEnd[row] = left + CARD_W;

        return {
          memo: m.memo,
          left,
          top: chart.plotTop + 6 + row * (CARD_H + CARD_GAP),
        };
      }).filter(Boolean),
    );
    /* rows가 바뀌면 y축 눈금 글자 폭이 달라져 plotLeft가 움직인다 — 그래서 의존성에 넣는다.
       언어를 바꾸면 차트가 새로 만들어지므로(아래 HighchartsReact의 key) 그때도 다시 잰다. */
  }, [memos, rows, range, chartH, i18n.language]);

  return (
    /* hmi-dark — 어두운 배경·유리 판·표 테마는 scada.css의 공용 규칙이 맡는다 */
    <div className="tr-page hmi-dark">
      <div className="tr-toolbar">
        <div className="tr-filter">
          <label className="tr-label" htmlFor="tr-start">{t('period')}</label>
          {/* 날짜를 직접 고르면 그 자리에서 자동갱신을 끈다.
              켜 둔 채로 고르면 30초 타이머가 돌면서 입력칸을 최근 24시간으로 되돌려,
              방금 넣은 시각이 조용히 날아간다(조회 버튼에서 끄는 것으로는 한 발 늦다). */}
          <DatePicker
            {...calProps}
            id="tr-start"
            selected={start}
            onChange={(d) => { stopFollow(); setStart(d); setQuick(null); }}
            maxDate={end ?? undefined}
            placeholderText={t('common:list.startTime')}
          />
          <span className="tr-tilde">~</span>
          <DatePicker
            {...calProps}
            selected={end}
            onChange={(d) => { stopFollow(); setEnd(d); setQuick(null); }}
            minDate={start ?? undefined}
            placeholderText={t('common:list.endTime')}
          />
          <button type="button" className="tr-btn" onClick={() => search(start, end)}>
            {t('common:list.search')}
          </button>
        </div>

        {/* 지금부터 N시간 전까지 — 누르면 위 입력칸도 같이 채워지고 바로 조회된다 */}
        <div className="tr-quick">
          {QUICK_HOURS.map((h) => (
            <button
              type="button"
              key={h}
              className={`tr-btn tr-quick-btn${quick === h ? ' is-on' : ''}`}
              onClick={() => applyQuick(h)}
            >
              {t('hours', { h })}
            </button>
          ))}
        </div>

        {/* 자동갱신 — 켜져 있으면 30초마다 보고 있는 구간을 지금까지 밀어서 다시 받는다.
            조회나 빠른 버튼으로 구간을 직접 정하면 꺼지고, 여기를 눌러 다시 켠다. */}
        <div className="tr-follow">
          <button
            type="button"
            className={`tr-btn tr-follow-btn${following ? ' is-on' : ''}`}
            onClick={toggleFollow}
            title={following ? t('followOnTip') : t('followOffTip')}
          >
            {following ? t('following') : t('follow')}
          </button>
          {/* 그래프를 끌어 좁힌 구간을 한 단계씩 되돌린다(zoomHistory). 되돌릴 게 없으면 흐리다 */}
          <button
            type="button"
            className="tr-btn tr-prev-btn"
            onClick={goBackRange}
            disabled={zoomHistory.length === 0}
            title={t('prevRangeTip')}
          >
            {t('prevRange')}
          </button>
        </div>

        {/* 메모 — 추가는 여기서, 수정·삭제는 차트의 깃발을 눌러서 한다 */}
        <div className="tr-memo">
          <button
            type="button"
            className="tr-btn"
            onClick={() => setMemoModal({})}
            title={t('memoAddTip')}
          >
            {t('memoAdd')}
          </button>

          {memoNote && <span className="tr-memo-note">{memoNote}</span>}
          {!memoNote && memos.length > 0 && (
            <span className="tr-memo-note">{t('memoCount', { n: memos.length })}</span>
          )}
        </div>

        {/* 내려받기는 메모가 아니라 트랜드 값에 대한 것이라 묶음을 따로 둔다.
            조회한 구간 중 지금 켜 둔 선만 나간다. 받을 게 없으면 눌리지 않는다 —
            빈 파일이 떨어지면 고장인지 자료가 없는 건지 알 수 없다. */}
        <div className="tr-export">
          <button
            type="button"
            className="tr-btn is-excel"
            onClick={handleDownload}
            disabled={loading || rows.length === 0 || shownCount === 0}
            title={shownCount === 0 ? t('excelNoLines') : t('excelTip')}
          >
            <IconFileSpreadsheet size={16} />
            {/* 태블릿 폭에서는 글자를 숨기고 아이콘만 — 조회줄을 한 줄에 넣기 위해(TrendPage.css) */}
            <span className="tr-btn-text">{t('common:list.excel')}</span>
          </button>

          {/* 지금 보고 있는 그래프를 그림으로. 메모 카드는 담기지 않는다(위 handleCapture 참고) */}
          <button
            type="button"
            className="tr-btn is-capture"
            onClick={handleCapture}
            disabled={loading || rows.length === 0}
            title={t('captureTip')}
          >
            <IconPhotoDown size={16} />
            <span className="tr-btn-text">{t('capture')}</span>
          </button>
        </div>

        {error && <span className="tr-error">{error}</span>}

        {/* 조회한 구간과 상태. 24시간이면 2880행이라 응답이 바로 오지 않을 수 있어,
            기다리는 중인지 / 구간에 데이터가 없는지를 구분해서 알린다 —
            빈 차트만 보이면 조회가 느린 건지 값이 없는 건지 알 수 없다.
            제대로 그려진 경우에는 아무 말도 붙이지 않는다(차트가 곧 답이다). */}
        {/* 조회 상태만 띄운다. 구간은 왼쪽 입력칸에 그대로 적혀 있고 차트 x축도
            그 구간에 못박혀 있어서, 여기에 또 적으면 같은 글자가 두 번 나온다. */}
        <span className="tr-range">
          {loading && t('querying')}
          {!loading && !error && rows.length === 0 && t('noData')}
        </span>
      </div>

      {/* 차트와 현재값 판을 가로로 나눈다 — 판은 폭 고정, 차트가 남는 폭을 차지한다 */}
      <div className="tr-body">
        <div className="tr-chart" ref={chartBoxRef}>
          {/* 메모 카드를 차트 위에 겹치려면 기준 상자가 필요하다. 이 칸은 차트 그림과
              크기가 같아서, 카드의 left/top을 Highcharts가 준 좌표 그대로 쓸 수 있다. */}
          <div className="tr-chart-wrap">
            {/* 서버 사본 결과 — 차트 오른쪽 위에 잠깐 떠 있다가 저절로 사라진다(SAVE_NOTE_MS).
                툴바 줄에 끼우면 폭에 따라 툴바가 한 줄 늘어 차트가 밀렸다 돌아온다 — 그래서 띄운다. */}
            {saveNote && (
              <div className={`tr-save-note${saveNote.ok ? '' : ' is-fail'}`} role="status">{saveNote.text}</div>
            )}
            {/* 높이는 chart.height로 직접 넘기므로(위 chartH) 컨테이너에는 폭만 준다.
                여기에 height: 100%를 같이 주면 SVG 높이와 겹쳐 흔들린다. */}
            {/* key — 언어를 바꾸면 차트를 새로 만든다. lang.locale은 차트를 만들 때만 읽혀서
                update로는 안 바뀐다(날짜가 "Oct 6일"처럼 섞인다). */}
            <HighchartsReact
              key={i18n.language}
              highcharts={Highcharts}
              options={chartOptions}
              containerProps={{ style: { width: '100%' } }}
              callback={(chart) => {
                chartRef.current = chart;
                /* 두 손가락 핀치가 끝났을 때 — Highcharts는 핀치 동안 축을 직접 늘려 두고
                   selection을 내지 않는다. 두 손가락으로 시작한 핀치(pinch)만, 손가락이 다
                   떨어진 순간에 다시 조회한다. 손가락 하나로 끈 것(툴팁)은 건드리지 않는다.
                   조회하든(새 구간은 옵션으로 들어온다) 너무 좁아 무시하든(MIN_SELECT_MS),
                   핀치가 남긴 축 범위(userMin/userMax)는 지운다 — 남겨 두면 축이 옵션의
                   조회 구간을 따르지 않는다.
                   컨테이너 요소에 거는 것이라 차트가 새로 만들어지면 같이 사라진다. */
                /* 오므리기(축소)는 Highcharts가 해 주지 않는다 — 받아 둔 데이터(조회 구간) 밖으로는
                   축을 넓히지 않기 때문이다(2026-12-07 태블릿에서 확인). 그래서 손가락 사이가
                   처음보다 좁아졌으면 그 비율만큼 구간을 직접 넓혀 조회한다. 두 손가락 가운데
                   시각은 제자리에 둔다. 벌리기(확대)는 Highcharts가 늘린 축 범위를 그대로 쓴다.
                   변화가 10% 안쪽이면 손이 떨린 것으로 보고 아무것도 하지 않는다. */
                let pinch = null;   // { d0, d1, tc } — 처음·마지막 손가락 간격(px), 처음 가운데 시각
                const fingers = (ev) => {
                  const [a, b] = [...ev.touches].map((tch) => chart.pointer.normalize(tch).chartX);
                  return { d: Math.abs(a - b), c: (a + b) / 2 };
                };

                /* 오므리기 미리보기(2026-12-07 사용자 요청) — Highcharts가 축소를 그려 주지 않으므로
                   선 묶음(seriesGroup)을 가로로 줄여, 손을 떼면 조회될 넓은 구간 안에서 지금 구간이
                   놓일 자리에 둔다. 양옆 빈 곳이 새로 받아 올 시간이다. 각 선의 clip도 같이 줄어
                   그림판 밖으로 나가지 않는다. seriesGroup에는 원래 transform이 없어서(Chart.js)
                   지워도 된다. 벌리기는 Highcharts가 그린다.
                   (구간 길이 글씨도 띄웠다가 같은 날 사용자 요청으로 뺐다.)
                   여기서 React 상태를 바꾸지 말 것 — 손가락이 움직일 때마다 화면을 다시 그리면
                   터치 처리 사이에 끼어들어 손 뗀 것을 놓쳤다(시험에서 실제로 그랬다). */
                const clearPreview = () => {
                  chart.seriesGroup?.element.removeAttribute('transform');
                };
                const showPreview = () => {
                  const ax = chart.xAxis?.[0];
                  if (!ax || !pinch?.d1) return;
                  const { d0, d1, tc } = pinch;
                  if (!(d1 < d0 * 0.9)) {
                    clearPreview();
                    return;
                  }
                  const { min: optMin, max: optMax } = ax.options;
                  const [nMin, nMax] = widenRange(optMin, optMax, tc, d0 / d1, Date.now());
                  const nSpan = nMax - nMin;
                  const s = (optMax - optMin) / nSpan;
                  const W = chart.plotWidth;
                  const L = chart.plotLeft;
                  const tx = L + ((optMin - nMin) / nSpan) * W - L * s;
                  chart.seriesGroup?.element.setAttribute('transform', `translate(${tx},0) scale(${s},1)`);
                };

                Highcharts.addEvent(chart.container, 'touchstart', (ev) => {
                  if (ev.touches?.length !== 2) return;
                  const { d, c } = fingers(ev);
                  pinch = { d0: d, d1: d, tc: chart.xAxis[0].toValue(c) };
                });
                Highcharts.addEvent(chart.container, 'touchmove', (ev) => {
                  if (pinch && ev.touches?.length === 2) {
                    pinch.d1 = fingers(ev).d;
                    showPreview();
                  }
                });
                /* 뗌(touchend/touchcancel)은 컨테이너가 아니라 document에서 받는다 — 핀치 도중
                   Highcharts가 손가락이 처음 닿은 SVG 요소를 다시 그려 떼어 내면, 그 요소에서
                   시작된 touchend가 컨테이너까지 올라오지 않아 놓친다(2026-12-07 시험에서 실제로
                   놓쳤다). Highcharts 자신도 같은 이유로 document에서 받는다(Pointer.js).
                   차트가 없어질 때(언어 변경으로 새로 만들 때 등) 풀어 준다. */
                const doc = chart.container.ownerDocument;
                const offCancel = Highcharts.addEvent(doc, 'touchcancel', () => {
                  if (!pinch) return;
                  pinch = null;
                  clearPreview();
                });
                const offEnd = Highcharts.addEvent(doc, 'touchend', (ev) => {
                  if (ev.touches?.length || !pinch) return;
                  const { d0, d1, tc } = pinch;
                  pinch = null;
                  clearPreview();
                  const ax = chart.xAxis?.[0];
                  if (!ax || !d0 || !d1) return;
                  const { min: optMin, max: optMax } = ax.options;
                  if (d1 > d0 * 1.1) {
                    const { min, max } = ax.getExtremes();
                    zoomToRef.current?.(min, max);
                  } else if (d1 < d0 * 0.9) {
                    const [nMin, nMax] = widenRange(optMin, optMax, tc, d0 / d1, Date.now());
                    zoomToRef.current?.(nMin, nMax);
                  }
                  // 핀치가 남긴 축 범위(userMin/userMax)는 늘 지운다(위 주석)
                  ax.setExtremes(undefined, undefined);
                });
                Highcharts.addEvent(chart, 'destroy', () => { offEnd(); offCancel(); });
              }}
            />

            {/* 핀치 중 미리보기 글씨 — '지금 구간 길이 → 손을 떼면 될 길이' */}

            {/* 메모 카드. 덮개 자체는 마우스를 통과시키고(pointer-events: none)
                카드만 받는다 — 안 그러면 차트 툴팁이 카드 뒤에서 죽는다. */}
            <div className="tr-memo-layer">
              {memoCards.map(({ memo, left, top }) => (
                <button
                  type="button"
                  key={memo.tcCnt}
                  className="tr-memo-card"
                  style={{ left, top }}
                  onClick={() => setMemoModal({ memo })}
                  title={`${memo.tcRegtime ?? ''}\n${memo.tcName ?? ''}\n${memo.tcDesc ?? ''}`}
                >
                  <span className="tr-memo-head">
                    <b>{memo.tcName}</b>
                    <i>{String(memo.tcRegtime ?? '').slice(11, 16)}</i>
                  </span>
                  <span className="tr-memo-desc">{memo.tcDesc}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 조회 구간의 마지막 값 + 그래프 표시 토글.
            "지금 값"이 아니라 "조회한 구간의 끝 값"이다 — 이 화면은 이력을 보는 곳이고,
            과거 구간을 조회했을 때 현재값을 띄우면 차트와 숫자가 어긋난다.
            토글이 곧 차트 범례 역할이라 그래프 쪽 범례는 꺼 두었다. */}
        <div className="tr-values">
          {/* 줄 배치만 인라인으로 — 버튼 모양은 위 도구줄의 .tr-btn을 그대로 쓴다.
              아래 줄(.tr-vrow)은 flex: 1로 늘어나므로 이 줄은 늘어나지 않게 막는다. */}
          <div className="tr-vall" style={{ flex: '0 0 auto', display: 'flex', gap: 6 }}>
            <button type="button" className="tr-btn" style={{ flex: 1 }} onClick={showAllSeries} title={t('showAllTip')}>
              {t('showAll')}
            </button>
            <button type="button" className="tr-btn" style={{ flex: 1 }} onClick={hideAllSeries} title={t('hideAllTip')}>
              {t('hideAll')}
            </button>
          </div>
          {VALUE_ROWS.map((r) => {
            const on = !hidden[r.key];
            const v = lastRow?.[r.key];
            const text = v == null ? '---' : String(v);
            return (
              <div className="tr-vrow" key={r.key}>
                {/* 이름을 누르면 그 선 쪽 축(O2는 왼쪽, 1~7존은 오른쪽)이 그 선의 범위로 바뀌고
                    그 축의 선이 모두 다시 그려진다. 다시 누르면 기본 범위로.
                    누른 선 표시는 밑줄(자리를 안 차지함)로만 한다 — 테두리·안쪽 여백을 주면
                    이름 칸이 좁아져 '1ZONE'이 잘린다. */}
                <button
                  type="button"
                  className={`tr-vlabel${focusKey === r.key ? ' is-focus' : ''}`}
                  style={focusKey === r.key ? { color: r.color, '--tr-focus': r.color } : undefined}
                  onClick={() => toggleFocus(r.key)}
                  aria-pressed={focusKey === r.key}
                  title={t(focusKey === r.key ? 'focusOffTip' : 'focusOnTip', {
                    label: rowLabel(r),
                    side: t(r.unit === 'mmV' ? 'left' : 'right'),
                  })}
                >
                  {rowLabel(r)}
                </button>

                <button
                  type="button"
                  className={`tr-toggle${on ? ' is-on' : ''}`}
                  onClick={() => toggleSeries(r.key)}
                  aria-pressed={on}
                  title={t(on ? 'hideTip' : 'showTip', { label: rowLabel(r) })}
                >
                  {/* 손잡이 — 켜지면 오른쪽으로 미끄러진다(CSS transform) */}
                  <i />
                </button>

                {/* 값 상자 + 그 아래 이 선의 y축 범위(이름을 눌렀을 때 축이 바뀌는 범위).
                    제어 권한이 있으면 범위를 눌러 고치고(수정 창), 없으면 보기만 한다.
                    저장된 범위가 없는 선(기본 범위)은 흐리게 — 범위를 정해 둔 선이 눈에 띄게 한다. */}
                <div className="tr-vval">
                  <span className="tr-vbox">
                    <em style={{ color: r.color }}>{text}</em>
                    <i style={{ color: r.color }}>{r.unit}</i>
                  </span>
                  {(() => {
                    const rg = rangeOf(r);
                    // '범위' 글자는 아주 좁은 화면에서 숨긴다(CSS .tr-vrange-word) — 숫자가 잘리지 않게
                    const rangeText = <><span className="tr-vrange-word">{`${t('rangeWord')} `}</span>{`${rg.min} ~ ${rg.max}`}</>;
                    const cls = `tr-vrange${rg.custom ? ' is-custom' : ''}`;
                    const tempId = ranges[r.key]?.tempId;
                    const what = t('rangeWhat', { label: rowLabel(r), min: rg.min, max: rg.max, unit: r.unit })
                      + (rg.custom ? '' : ` (${t('defaultMark')})`);
                    return canEditRange && tempId != null ? (
                      <button
                        type="button"
                        className={`${cls} is-editable`}
                        onClick={() => setRangeModal(r)}
                        title={t('rangeEditTip', { what })}
                      >
                        {rangeText}
                      </button>
                    ) : (
                      <span className={cls} title={what}>{rangeText}</span>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 추가·수정·삭제를 한 창에서 한다. memo가 있으면 수정 모드다.
          저장이 끝나면 memoSeq를 올려 같은 구간의 메모만 다시 받는다. */}
      {memoModal && (
        <TrendMemoModal
          memo={memoModal.memo}
          onClose={() => setMemoModal(null)}
          onSaved={() => setMemoSeq((n) => n + 1)}
        />
      )}

      {/* 선 하나의 y축 범위 수정. 저장하면 범위 목록을 다시 받아 차트에 바로 반영한다.
          다른 기기는 30초 안에 따라온다(RANGE_POLL_MS). */}
      {rangeModal && (
        <TrendRangeModal
          row={rangeModal}
          tempId={ranges[rangeModal.key]?.tempId}
          current={rangeOf(rangeModal)}
          custom={rangeOf(rangeModal).custom}
          defaults={defaultRangeOf(rangeModal)}
          onClose={() => setRangeModal(null)}
          onSaved={() => loadRanges()}
        />
      )}
    </div>
  );
}
