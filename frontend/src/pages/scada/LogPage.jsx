import { useEffect, useMemo, useRef, useState } from 'react';
import DatePicker from 'react-datepicker';
import { format } from 'date-fns';
import { IconFileSpreadsheet } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import HmiTable from '../../components/scada/HmiTable';
import downloadXlsx from '../../components/scada/downloadXlsx';
import useCalLocale from '../../components/scada/useCalLocale';
import { getLogList } from '../../api/scada/logApi';
// 라이브러리 기본 스타일을 먼저 깔고, AlarmHistPage.css의 .ah-cal 규칙이 HMI 톤으로 덮어쓴다.
import 'react-datepicker/dist/react-datepicker.css';
/* 툴바·달력·표 레이아웃이 경보이력 화면과 같아서 그 CSS를 그대로 쓴다(ah-* 클래스).
   따로 복제하면 한쪽만 고쳐지는 일이 생긴다. */
import './AlarmHistPage.css';

/* ===========================================================================
   로그 화면 — scada_log 조회

   조작 이력이다: 누가(user_name) 어떤 PLC 주소(address)에 어떤 값(send_value)을
   언제(insert_date) 써 넣었는지. 컬럼 field는 DB 컬럼을 카멜케이스로 바꾼 이름 그대로 쓴다
   (send_value → sendValue). MyBatis에 mapUnderscoreToCamelCase가 켜져 있어서
   백엔드가 따로 매핑하지 않아도 이 이름으로 내려온다.

   log_id는 표에 넣지 않는다 — PK라 작업자가 볼 이유가 없다. 정렬은 백엔드가
   log_id DESC로 하고 있어서 최신이 위에 온다(NO 열이 그 순서다).
   =========================================================================== */

/* 입력칸에 보이는 형식이자 직접 타이핑할 때 파싱되는 형식.
   달력에서는 분 단위까지만 고를 수 있고(라이브러리 제약), 초까지 지정하려면
   칸에 직접 적으면 된다. */
const TIME_FORMAT = 'yyyy-MM-dd HH:mm:ss';

/* 한 페이지에 뿌릴 행 수. HmiTable 기본값(20)을 덮어쓴다.
   화면에서 20/50/100/200 중에 다시 고를 수 있고, 여기 값은 처음 열었을 때의 선택이다.
   모듈 상수로 두는 이유는 매 렌더 새 객체를 넘기지 않기 위해서다. */
/* 경보이력과 같은 규칙 — 한 페이지 20행, 행 수 고르는 칸은 뺀다.
   이 화면은 AlarmHistPage.css를 같이 쓰므로 페이지 버튼 가운데 정렬도 그대로 따라온다. */
const LOG_OPTIONS = {
  paginationSize: 20,
  paginationSizeSelector: false,
};

/* 실패사유 열에서 걸러 볼 이름들. 자바가 넣는 문구 그대로여야 한다
   (ScadaServiceImpl의 FAIL_* 상수). 글자가 하나라도 다르면 골라도 아무것도 안 걸린다.

   각각이 무슨 상황인지는 저쪽 상수 옆에 적어 두었다. 화면에는 설명을 두지 않는다 —
   작업자가 보고 조치할 수 있는 내용이 아니고, 개발자는 코드를 보면 된다.

   DB에는 한글 문구 그대로 저장되어 있다. 화면·엑셀에 보일 때만 사전(log.reason.*)의
   글자로 바꾼다 — 거르는 값은 DB 값 그대로라 언어를 바꿔도 거르기가 맞게 걸린다. */
const FAIL_REASONS = {
  '연결 실패': 'connect',
  '응답 시간 초과': 'timeout',
  '서버 오류': 'server',
  '쓰기 거부': 'rejected',
  '응답 없음': 'noResponse',
};

export default function LogPage() {
  const { t } = useTranslation('log');
  const calLocale = useCalLocale();
  /** DB의 실패사유(한글) → 지금 언어. 모르는 값은 그대로 둔다(새 분류가 생겨도 뜻은 전해진다). */
  const reasonText = (v) => (FAIL_REASONS[v] ? t(`reason.${FAIL_REASONS[v]}`) : v);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // 기록시각 조회 범위. DatePicker가 다루는 값이라 Date 객체이고, 비어 있으면 null이다.
  const [startTime, setStartTime] = useState(null);
  const [endTime, setEndTime] = useState(null);

  /* 마지막으로 보낸 요청 번호. 늦게 도착한 이전 응답이 최신 결과를 덮어쓰지 않게 하고,
     화면을 벗어난 뒤 도착한 응답도 무시하게 한다(StrictMode의 이중 실행 포함). */
  const reqIdRef = useRef(0);

  /* 내려받기에 쓸 Tabulator 인스턴스. 화면에 걸린 검색·정렬 그대로 내보내려면
     rows(걸러지기 전 원본)가 아니라 표 자체에 물어봐야 한다. */
  const tableRef = useRef(null);

  /* 달력이 펼쳐져 있는지. Enter가 날짜 확정인지 조회인지 구분하는 데만 쓴다
     (아래 handleKeyDown 참고). 화면을 다시 그릴 필요가 없어 state가 아닌 ref로 둔다. */
  const calOpenRef = useRef(false);

  /* 조회 조건을 인자로 받는다 — state를 직접 읽지 않아야 마운트 시 1회 호출과
     버튼 클릭 호출이 같은 함수를 쓸 수 있다. */
  const search = (start, end) => {
    if (start && end && start > end) {
      setError(t('common:list.startAfterEnd'));
      return;
    }

    const params = {};
    if (start) params.startTime = format(start, TIME_FORMAT);
    if (end) params.endTime = format(end, TIME_FORMAT);

    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError('');

    getLogList(params)
      .then((res) => {
        if (reqId === reqIdRef.current) setRows(res.data ?? []);
      })
      .catch((e) => {
        if (reqId === reqIdRef.current) {
          setRows([]);
          setError(e.response?.data?.message ?? t('loadFailed'));
        }
      })
      .finally(() => {
        if (reqId === reqIdRef.current) setLoading(false);
      });
  };

  // 처음 열 때는 범위 없이 전체를 부르고, 이후에는 조회 버튼(또는 Enter)으로만 다시 부른다.
  useEffect(() => {
    search(null, null);
    // 마운트 시 1회만 — search는 인자로만 조건을 받으므로 의존성이 없다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* 입력 칸에서 Enter를 치면 조회한다(폼이 없어 기본 제출 동작이 없다).
     단 달력이 펼쳐져 있을 때의 Enter는 라이브러리가 '날짜 선택 확정'으로 쓰므로
     비켜 준다 — 그때 조회를 걸면 아직 반영 전인 이전 값으로 조회하게 된다.
     달력이 닫힌 뒤 한 번 더 누르면 조회된다. */
  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !calOpenRef.current) search(startTime, endTime);
  };

  // 두 칸이 동시에 열릴 일이 없어 ref 하나를 같이 쓴다.
  const calProps = {
    // locale·timeCaption·dateFormatCalendar(달력 제목 '2026년 9월') — 지금 언어대로
    ...calLocale,
    dateFormat: TIME_FORMAT,
    showTimeSelect: true,
    timeIntervals: 1,
    /* 연·월을 골라 뛸 수 있게 한다 — 화살표만 있으면 2년 전으로 가려고 24번 눌러야 한다.
       'select'는 OS 기본 드롭다운이라 자리를 덜 먹고 터치로도 고르기 쉽다. */
    showMonthDropdown: true,
    showYearDropdown: true,
    dropdownMode: 'select',
    isClearable: true,
    className: 'ah-date',
    calendarClassName: 'ah-cal',
    popperClassName: 'ah-cal-pop',
    onKeyDown: handleKeyDown,
    onCalendarOpen: () => { calOpenRef.current = true; },
    onCalendarClose: () => { calOpenRef.current = false; },
  };

  /* columns가 바뀌면 표를 통째로 다시 만들기 때문에 한 번만 만든다.

     폭 배분 — 래퍼가 layout: 'fitColumns'라서, width를 준 컬럼은 고정이고 width가
     없는 컬럼들이 남는 공간을 widthGrow 비율대로 나눠 갖는다. 번호/ID/시각처럼 값
     길이가 일정한 컬럼은 width로 고정하고, 주소·설명·전송값만 늘어나게 둔다(설명이 제일 길다).

     고정폭 + minWidth의 합은 태블릿 가로(960px)에서 표에 남는 폭(약 925px)을 넘지 않아야
     한다 — 넘으면 가로 스크롤이 생긴다. 지금 합은 916px이다(설명 열을 넣으면서 주소·전송값의
     최소 폭을 줄였다. 주소는 'M3001'처럼 짧다). */
  const columns = useMemo(
    () => [
      { title: t('common:term.no'), formatter: 'rownum', hozAlign: 'center', width: 60 },
      /* 열 머리의 검색칸(headerFilter) — 조회는 기간으로 하고, 받아온 목록 안에서
         다시 좁힐 때 쓴다. 이 화면에서 제일 자주 찾는 건 '그 태그를 언제 건드렸나'라
         태그주소에 먼저 붙인다. */
      { title: t('col.name'), field: 'userName', width: 110, hozAlign: 'center', headerFilter: 'input' },
      {
        title: t('col.address'), field: 'address', minWidth: 110, widthGrow: 1, tooltip: true,
        hozAlign: 'center', headerFilter: 'input', headerFilterPlaceholder: t('addrSearch'),
      },
      {
        /* 태그 설명 — 값을 보낼 때 ez_scada.folders_tags.description을 그대로 복사해 둔 것이다
           (ScadaUserMapper의 insertLog). 그래서 나중에 설명을 고쳐도 지난 기록은 그때 글자 그대로다.
           설명 칸이 생기기 전에 쌓인 기록과 설명이 없는 태그는 비어 있다 — 실패사유처럼 '—'로 채운다.
           글이 길어서 왼쪽 정렬, 잘리면 툴팁으로 다 보인다. */
        title: t('col.description'), field: 'description', minWidth: 160, widthGrow: 3, tooltip: true,
        hozAlign: 'center', headerFilter: 'input', headerFilterPlaceholder: t('descSearch'),
        formatter: (cell) => cell.getValue() || '—',
      },
      { title: t('col.sendValue'), field: 'sendValue', minWidth: 80, widthGrow: 1, hozAlign: 'center', headerFilter: 'input' },
      {
        /* PLC 쓰기 결과. 자바가 C# 응답을 확인해서 넣는다 — "웹이 값을 보냈고 C#이 썼다"는
           뜻이지, PLC 프로그램이 그 값을 받아 설비를 움직였다는 뜻은 아니다. */
        title: t('col.result'), field: 'writeSuccess', width: 96, hozAlign: 'center',
        /* 값이 boolean이라 고르는 칸의 값은 문자열('true')로 들어온다 — String()으로
           맞춰 비교하지 않으면 골라도 아무것도 안 걸린다. */
        headerFilter: 'list',
        headerFilterParams: { values: { '': t('common:list.all'), true: t('ok'), false: t('fail') } },
        headerFilterFunc: (headerValue, rowValue) => String(rowValue) === headerValue,
        // 화면에는 배지지만 파일에는 글자로 남아야 한다(경보이력의 경보상태와 같은 규칙)
        excelValue: (v) => (v == null ? '' : (v ? t('ok') : t('fail'))),
        /* 세 갈래다. 이 컬럼이 생기기 전에 쌓인 행은 값이 비어 있는데, 그걸 '실패'로
           그리면 멀쩡히 나간 조작이 전부 실패로 보인다 — 빈 값은 '—'로 따로 둔다. */
        formatter: (cell) => {
          const v = cell.getValue();
          if (v == null) return '<span class="ht-badge off">—</span>';
          return v
            ? `<span class="ht-badge ok">${t('ok')}</span>`
            : `<span class="ht-badge on">${t('fail')}</span>`;
        },
      },
      {
        /* 실패한 줄에만 값이 있다. 자바가 정해진 문구 몇 개 중 하나로 분류해 넣으므로
           (ScadaServiceImpl의 FAIL_* 상수) 고르는 칸으로 걸러 볼 수 있다.
           예외 원문은 저장하지 않는다 — 그건 누를 때 화면에 뜨는 안내에만 붙는다. */
        title: t('col.failReason'), field: 'failReason', width: 120, hozAlign: 'center',
        headerFilter: 'list',
        /* 고르는 목록은 위 표에서 만든다 — 분류가 늘면 그 표만 고치면 따라온다.
           값(왼쪽)은 DB 문구 그대로, 보이는 글자(오른쪽)만 지금 언어다. */
        headerFilterParams: {
          values: {
            '': t('common:list.all'),
            ...Object.fromEntries(Object.keys(FAIL_REASONS).map((k) => [k, reasonText(k)])),
          },
        },
        // 성공한 줄은 비어 있다 — 빈 칸이 줄줄이 보이면 표가 지저분해서 '—'로 채운다
        formatter: (cell) => (cell.getValue() ? reasonText(cell.getValue()) : '—'),
        excelValue: (v) => (v ? reasonText(v) : ''),
      },
      {
        // yyyy-MM-dd HH:mm:ss 가 딱 들어가는 폭. 더 주면 가운데만 비어 보인다.
        title: t('col.time'), field: 'insertDate', width: 180, hozAlign: 'center',
        /* TIMESTAMP를 String으로 받기 때문에 드라이버에 따라 '2026-09-02 15:21:07.0'처럼
           소수부가 붙어 올 수 있다. 초까지만 잘라서 다른 화면의 시각 표기와 맞춘다. */
        formatter: (cell) => (cell.getValue() ?? '').slice(0, 19),
        // 파일에도 화면과 같은 모양으로 나가야 한다 — 엑셀에만 '.0'이 붙으면 어색하다
        excelValue: (v) => (v ?? '').slice(0, 19),
      },
    ],
    // 언어가 바뀌면 t가 바뀐다 — 그때 열 제목·배지 글자를 새로 만든다(표도 다시 그려진다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t]
  );

  return (
    /* hmi-dark — 어두운 배경·유리 판·표 테마는 scada.css의 공용 규칙이 맡는다 */
    <div className="ah-page hmi-dark">
      <div className="ah-toolbar">
        <div className="ah-filter">
          <label className="ah-label" htmlFor="log-start">{t('col.time')}</label>
          {/* maxDate/minDate로 달력에서 뒤집힌 범위를 못 고르게 막고,
              칸에 직접 적어 넣은 경우는 search가 한 번 더 걸러낸다. */}
          <DatePicker
            {...calProps}
            id="log-start"
            selected={startTime}
            onChange={setStartTime}
            maxDate={endTime ?? undefined}
            placeholderText={t('common:list.startTime')}
          />
          <span className="ah-tilde">~</span>
          <DatePicker
            {...calProps}
            selected={endTime}
            onChange={setEndTime}
            minDate={startTime ?? undefined}
            placeholderText={t('common:list.endTime')}
          />
          <button
            type="button"
            className="ah-btn"
            onClick={() => search(startTime, endTime)}
            disabled={loading}
          >
            {t('common:list.search')}
          </button>

          {/* 화면에 걸린 검색·정렬 그대로 나간다. 받을 게 없으면 눌리지 않는다. */}
          <button
            type="button"
            className="ah-btn is-excel"
            onClick={() => downloadXlsx(tableRef.current, '조작로그')}
            disabled={loading || rows.length === 0}
            title={t('common:list.excelTitle')}
          >
            <IconFileSpreadsheet size={16} />
            {t('common:list.excel')}
          </button>
        </div>

        {error && <span className="ah-error">{error}</span>}
        <span className="ah-count">
          {loading ? t('common:list.loading') : t('common:list.total', { n: rows.length })}
        </span>
      </div>

      <div className="ah-table">
        <HmiTable
          data={rows}
          columns={columns}
          options={LOG_OPTIONS}
          height="100%"
          /* 20행이 칸보다 짧으면 마지막 행과 페이지 버튼 사이가 벌어진다 —
             행 수는 그대로 두고 높이를 늘려 칸을 꽉 채운다. */
          fitRows
          onTableReady={(t) => { tableRef.current = t; }}
        />
      </div>
    </div>
  );
}
