import { tagState, TAG_ON, TAG_UNKNOWN } from '../../api/scada/foldertagApi';

/* ===========================================================================
   퍼지 상태 램프 — 연소화면 '전 존 퍼지' 판과 개별연소 창의 '존 퍼지'가 같이 쓴다.

   태그 세 개를 같이 보고 램프 하나를 그린다(2026-12-01 사용자 지정):
     doing = 1 → '퍼지 중'  노랑 점멸
     done  = 1 → '퍼지완료' 초록
     ready = 1 → '퍼지준비' 빨강
     셋 다 0   → 회색(꺼짐)
   둘 이상 1이면 중 → 완료 → 준비 순으로 앞의 것을 그린다 — 아직 돌고 있는데 완료로
   보이면 안 된다. 1인 것이 없고 하나라도 못 읽으면 점선(모름)이다.

   글자는 combustion.json의 purgeState.<key>.
   =========================================================================== */

/** 존 퍼지 램프 태그 — 1존 M110~M112, 2존 M115~M117 … 7존 M140~M142 (존마다 5 간격, 중·완료·준비 순) */
export const zonePurgeTags = (zone) => ({
  doing: `cb_z${zone}_purge_doing_lamp`,
  done: `cb_z${zone}_purge_complete_lamp`,
  ready: `cb_z${zone}_purge_ready_lamp`,
});

/** 전 존 퍼지 램프 태그 — M107 / M108 / M109 */
export const ALL_PURGE_TAGS = {
  doing: 'all_purge_doing_lamp',
  done: 'all_purge_complete_lamp',
  ready: 'all_purge_ready_lamp',
};

/**
 * @param values 폴링 값 맵 { 태그이름: 값 }
 * @param tags   { doing, done, ready } 태그 이름
 * @returns { cls, key } — cls는 .hmi-lampbox에 붙일 클래스, key는 글자 사전 키
 */
export function purgeState(values, tags) {
  const st = (tag) => tagState(values?.[tag]);
  if (st(tags.doing) === TAG_ON) return { cls: ' is-warn is-blink', key: 'doing' };
  if (st(tags.done) === TAG_ON) return { cls: ' is-on', key: 'done' };
  if (st(tags.ready) === TAG_ON) return { cls: ' is-alarm', key: 'ready' };
  if ([tags.doing, tags.done, tags.ready].some((tag) => st(tag) === TAG_UNKNOWN)) {
    return { cls: ' is-unknown', key: 'unknown' };
  }
  return { cls: '', key: 'off' };
}
