import axiosInstance from '../axiosInstance';
import plcApiInstance from '../plcApiInstance';
import i18n from '../../i18n';

/* ===========================================================================
   folders_tags 태그 읽기·쓰기. 두 경로가 다르다.

   읽기 — C#(5050)을 직접 부른다. C#이 백그라운드로 폴링해 메모리에 들고 있는 값을
          꺼내오는 것이라 1초마다 불러도 PLC 왕복이 늘지 않는다.

   쓰기 — 자바(8081)를 거친다. C#으로 바로 보내면 더 짧지만, C#은 로그인한 사용자가
          누군지 모른다(세션은 자바에 있다). 누가 무엇을 바꿨는지 scada_log에 남겨야
          하므로, 사용자를 아는 자바가 쓰기를 수행하고 그 자리에서 기록한다.
          프론트가 쓰고 나서 따로 로그 요청을 보내는 방식이면, 쓰기는 나갔는데
          로그 요청이 실패하는 경우에 기록이 비어 버린다.
   =========================================================================== */

/* PLC 값 폴링 주기 — 모든 화면이 이 값 하나로 C# 캐시를 받아 온다(2026-10-30 0.9초로 통일).
   버튼을 누른 뒤에도 PLC를 따로 바로 읽지 않는다 — 바뀐 값은 이 주기의 폴링으로만 들어온다
   (예전엔 누른 직후 그 램프를 PLC에서 직접 읽었는데, 사용자 결정으로 없앴다). */
export const PLC_POLL_MS = 250;

/** 램프/값 상태 — C#은 읽기 실패나 아직 안 읽은 태그를 null로 준다. */
export const TAG_ON = 'on';
export const TAG_OFF = 'off';
export const TAG_UNKNOWN = 'unknown';

/**
 * 태그 raw 값을 세 상태로 판정한다.
 *
 * null(=읽기 실패·미폴링)을 '꺼짐'으로 뭉개지 않는 것이 요점이다 — 못 읽은 램프가
 * 정상으로 보이면 설비 상태를 잘못 읽는다.
 * 0보다 크면 ON으로 보는 건 C#의 TreatNonZeroAsOn 기본값(true)과 맞춘 것이다.
 */
export function tagState(raw) {
  if (raw == null || raw === '') return TAG_UNKNOWN;
  const n = Number(raw);
  if (!Number.isFinite(n)) return TAG_UNKNOWN;
  return n > 0 ? TAG_ON : TAG_OFF;
}

/**
 * 태그 이름 규칙 — 명령 태그 이름 뒤에 '_lamp'를 붙인 것이 그 버튼의 램프 태그다.
 *   main_gas_open_cmd(M320)   ↔ main_gas_open_cmd_lamp(M620)
 *   cb_z1_b1_on_cmd(M380)     ↔ cb_z1_b1_on_cmd_lamp(M680)
 *
 * 프로젝트 전체가 이 규칙 하나를 쓴다(알람화면의 alarm_1000 ↔ alarm_1000_lamp도 같다).
 * 화면마다 규칙이 갈리면 여기서 분기해야 하므로, 태그를 넣을 때 이 형태로 맞춘다.
 */
export function lampOf(cmdName) {
  return `${cmdName}_lamp`;
}


/**
 * 명령 태그의 램프 상태를 클래스 문자열로 바꾼다. 켜진 램프에 붙일 클래스를 받는다 —
 * 같은 1이라도 화면마다 뜻이 달라서(운전 중이면 초록, 정지 중이면 빨강) 색은 호출부가 정한다.
 *
 * 값을 한 번도 못 받았거나 그 램프만 못 읽었으면 '모름'으로 둔다. 꺼진 것으로 그리면
 * 실제로 돌고 있는 설비를 멈춘 것으로 보여주게 된다.
 *
 * litWhen으로 "몇일 때 켜지는지"를 뒤집을 수 있다. 대부분 1일 때 켜지지만
 * 0일 때 켜지는 램프가 실제로 있다(MAIN GAS CLOSE) — PLC가 그렇게 주는 것이라
 * 화면에서 맞춰야 한다. 이걸 태그 이름 규칙으로는 표현할 수 없어서 화면이 지정한다.
 *
 * @param values 폴링으로 받은 { 태그이름: 값 } 맵. null이면 아직 못 받은 상태
 * @param cmdName 명령 태그 이름(램프 이름은 여기서 만든다)
 * @param onClassName 램프가 켜졌을 때 붙일 클래스(' is-on' / ' is-alarm')
 * @param litWhen TAG_ON(기본, 값이 1일 때 켜짐) 또는 TAG_OFF(값이 0일 때 켜짐)
 */
export function lampClassOf(values, cmdName, onClassName, litWhen = TAG_ON) {
  if (!values) return ' is-unknown';
  const st = tagState(values[lampOf(cmdName)]);
  if (st === TAG_UNKNOWN) return ' is-unknown';
  return st === litWhen ? onClassName : '';
}

/**
 * 한 폴더의 태그 값 전체 — { lastPollAt, values: { 태그이름: 값 } }
 *
 * C#은 배열로 준다:
 *   { success, folderId, lastPollAt, tags: [{ name, address, value }, ...] }
 * folderId를 빼면 folders_tags.id를 키로 한 맵이 오는데, 그러면 화면이 DB의
 * auto increment 값에 묶인다. 이름으로 찾는 쪽을 쓴다.
 *
 * 배열을 여기서 맵으로 바꿔 돌려준다 — 화면은 응답 형태를 몰라도 되고,
 * 태그가 수백 개여도 매 렌더마다 find로 훑지 않는다.
 */
export function getFolderTagValues(folderId) {
  return plcApiInstance
    .get('/api/foldertag/values', { params: { folderId } })
    .then((res) => {
      const body = res.data ?? {};
      const values = {};
      (body.tags ?? []).forEach((t) => { values[t.name] = t.value; });
      return { lastPollAt: body.lastPollAt ?? null, values };
    });
}

/**
 * 한 폴더의 실수 태그(real_folders_tags) 값 — { 태그이름: 숫자 } (2026-12-30 추가).
 *
 * folders_tags와 따로 C#의 실수 태그 폴러(RealTagMonitorService)가 워드 두 개를 IEEE 754 실수로
 * 바꿔 메모리에 들고 있는 값을 받는다 — PLC 왕복은 없다. C#은
 *   { success, lastPollAt, tags: [{ name, value, status: ok|error|wait|off, ... }] }
 * 로 주고, status가 ok가 아니면(읽기 실패·아직 안 읽음·사용 중지) 값을 null로 둔다 —
 * 못 읽은 값을 0으로 그리면 실제 0과 구분되지 않는다.
 */
export function getRealTagValues(folderId) {
  return plcApiInstance
    .get('/api/admin/realtags', { params: { folderId } })
    .then((res) => {
      const body = res.data ?? {};
      if (body.success === false) throw new Error(body.error || 'real tag read failed');
      const values = {};
      (body.tags ?? []).forEach((t) => { values[t.name] = t.status === 'ok' ? t.value : null; });
      return values;
    });
}

/**
 * 태그 하나의 폴링값(C# 캐시)을 이름으로 받는다 — PLC 왕복이 없어 주기적으로 불러도 된다.
 * 폴더 전체(getFolderTagValues)를 받기엔 볼 태그가 한두 개뿐일 때 쓴다(머리줄의 ALARM RESET 등).
 * 이 API는 folderId를 안 받고 같은 이름을 가진 태그를 전부 준다 — alarm_reset은 알람화면(6)과
 * 구동화면(9)에 같은 주소로 들어 있어서 둘 다 온다. 부르는 쪽 폴더를 골라 쓰고, 없으면 첫 번째.
 * 태그가 없으면 undefined, 못 읽었으면 null.
 */
export function getTagValueByName(folderId, name) {
  return plcApiInstance
    .get('/api/foldertag/value/by-name', { params: { name } })
    .then((res) => {
      const tags = res.data?.tags ?? [];
      const tag = tags.find((x) => x.folderId === folderId) ?? tags[0];
      return tag ? tag.value : undefined;
    });
}

/**
 * 태그에 값 쓰기 — 자바를 거쳐 실제로 PLC에 나가고, scada_log에 기록된다.
 *
 * 비트/워드는 C#이 주소의 디바이스 문자로 가른다(M/L/X/Y/B/S=비트, D/W/R=워드).
 * folders_tags.type 컬럼은 보지 않으므로 여기서도 신경 쓸 필요가 없다.
 *
 * folderId를 반드시 같이 넘긴다 — 태그 이름은 폴더 안에서만 유일해서(UNIQUE
 * (folder_id, name)), 여러 폴더에 같은 이름이 있으면 C#이 "특정할 수 없음"으로
 * 거부한다. 엉뚱한 설비에 쓰는 사고를 막는 장치다.
 *
 * @param log false면 기록하지 않는다. momentary 버튼을 뗄 때 나가는 0이 그렇다 —
 *            사람이 한 조작이 아니라 누름의 자동 해제라서, 기록하면 버튼 한 번에
 *            로그가 두 줄씩 쌓여 읽기 어려워진다.
 * @param logValue 로그의 전송값에 대신 남길 화면 값. 소수 칸(P 등)은 PLC에 10을 곱한
 *            정수를 보내서, 이걸 안 주면 3.5를 넣었는데 로그에 35로 남는다.
 *            없으면 value가 그대로 남는다.
 */
export function writeTag(folderId, name, value, log = true, logValue) {
  /* 필드명이 자바 ScadaUser의 것이다 — sendValue와 address는 곧 scada_log의 컬럼이라,
     서비스가 C# 응답의 address만 채워 넣고 그대로 INSERT할 수 있다. */
  return axiosInstance
    .post('/api/scada/writeTag', {
      folderId,
      tagName: name,
      sendValue: String(value),
      writeLog: log,
      logValue: logValue == null ? undefined : String(logValue),
    })
    .then((res) => {
      const body = res.data ?? {};
      if (!body.success) throw new Error(body.message || i18n.t('api.plcWriteFailed'));
      return body;
    });
}

/**
 * 실수 태그(real_folders_tags)에 값을 쓴다 — 2026-12-31 추가(엔지니어링 속도비).
 *
 * writeTag와 같은 자바 경로(로그인 확인·scada_log 기록)를 타고, realTag 표시만 붙인다 —
 * 자바가 C#의 실수 쓰기 주소로 보내고 C#이 워드 두 개로 나눠 쓴다. 그래서 소수 칸이어도
 * ×10 정수로 바꾸지 않고 넣은 값(12.5)을 그대로 보낸다(로그에도 그 값이 남는다).
 * 화면이 C#을 직접 부르지 않는 이유: C#은 실수 쓰기를 서버 PC에서 온 요청만 받는다.
 */
export function writeRealTag(folderId, name, value) {
  return axiosInstance
    .post('/api/scada/writeTag', {
      folderId,
      tagName: name,
      sendValue: String(value),
      writeLog: true,
      realTag: true,
    })
    .then((res) => {
      const body = res.data ?? {};
      if (!body.success) throw new Error(body.message || i18n.t('api.plcWriteFailed'));
      return body;
    });
}
