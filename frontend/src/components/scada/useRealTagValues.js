import { useEffect, useState } from 'react';
import { getRealTagValues, PLC_POLL_MS } from '../../api/scada/foldertagApi';

/**
 * 한 폴더의 실수 태그(real_folders_tags) 값을 폴링한다 — useFolderTagValues의 실수판(2026-12-30).
 *
 * 주기는 다른 값과 같은 PLC_POLL_MS. C#이 자기 주기로 PLC를 읽어 메모리에 들고 있는 값을
 * 받아오는 것이라 자주 불러도 PLC 왕복은 늘지 않는다. 응답을 받은 뒤 다음 타이머를 건다
 * (C#이 멈췄을 때 요청이 쌓이지 않게).
 *
 * 통신이 실패하면 마지막 값을 지우지 않는다 — 통신 안내는 같은 화면의 useFolderTagValues가
 * 이미 띄운다(같은 C# 서버라 같이 끊긴다).
 *
 * @param folderId real_folders_tags.folder_id. null이면 폴링하지 않는다.
 * @returns {object|null} { 태그이름: 숫자 또는 null }. null이면 아직 한 번도 못 받음
 */
export default function useRealTagValues(folderId) {
  const [values, setValues] = useState(null);

  useEffect(() => {
    if (folderId == null) return undefined;
    let alive = true;
    let timer;

    const tick = () => {
      getRealTagValues(folderId)
        .then((next) => { if (alive) setValues(next); })
        .catch(() => { /* 마지막 값을 그대로 둔다 */ })
        .finally(() => { if (alive) timer = setTimeout(tick, PLC_POLL_MS); });
    };

    tick();
    return () => { alive = false; clearTimeout(timer); };
  }, [folderId]);

  return values;
}
