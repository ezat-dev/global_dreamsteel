-- 2026-12-02 구동·연소 화면 좌우 반전(오른쪽이 입구·1존, 왼쪽이 출구·7존)에 맞춰
-- folders_tags.description의 위치 말을 고친다. 서버 PC(ez_scada)에서 직접 실행.
--
-- 지난 로그(global_dreamsteel.scada_log.description)는 기록할 때의 설명을 복사해 둔 것이라
-- 여기서 고쳐도 바뀌지 않는다. 새로 쌓이는 로그부터 새 설명이 붙는다.

-- ---------------------------------------------------------------------------
-- 1) 먼저 조회 — 위치 말이 들어간 설명을 모두 찾는다. 결과를 보내 주면 UPDATE를 만들어 준다.
--    (COLLATE는 컬럼 쪽에 붙인다 — 접속 문자셋이 달라도 같은 결과가 나오게)
-- ---------------------------------------------------------------------------
SELECT folder_id, name, address, description
FROM ez_scada.folders_tags
WHERE description COLLATE utf8mb4_general_ci REGEXP '왼쪽|오른쪽|좌측|우측|왼편|오른편|맨 ?끝|첫째|둘째|셋째|넷째|left|right'
ORDER BY folder_id, name;

-- ---------------------------------------------------------------------------
-- 2) 이미 아는 것 — 조회 결과에 나오면 실행한다. 이름으로 한 행씩만 고친다.
-- ---------------------------------------------------------------------------

-- 구동화면 출구 제품감지 램프 2개(sql/drive_product_detect_lamps_261202.sql로 넣은 것).
-- 그림이 뒤집혀 쿨링챔버 '왼쪽', 출구 롤러 '맨 왼쪽'이 되었다.
UPDATE ez_scada.folders_tags
SET description = '출구 제품감지 램프(쿨링챔버 왼쪽)'
WHERE folder_id = 9 AND name = 'discharge_cc_product_detect_lamp';

UPDATE ez_scada.folders_tags
SET description = '출구 제품감지 램프(출구 롤러 맨 왼쪽)'
WHERE folder_id = 9 AND name = 'discharge_end_product_detect_lamp';

-- 로 순환 팬 2·3 — 화면 사전도 팬 2 = 쿨링챔버 오른쪽, 팬 3 = 왼쪽으로 바꿨다.
-- 설명 원문을 몰라서 '왼쪽'↔'오른쪽'만 맞바꾼다(위치 말이 없으면 아무것도 바뀌지 않는다).
-- 1) 조회에서 fan2_lamp / fan3_lamp가 나왔을 때만 실행할 것. 두 번 실행하면 도로 뒤집힌다.
UPDATE ez_scada.folders_tags
SET description = REPLACE(REPLACE(REPLACE(description, '왼쪽', '#L#'), '오른쪽', '왼쪽'), '#L#', '오른쪽')
WHERE folder_id = 9 AND name IN ('fan2_lamp', 'fan3_lamp');

-- 확인
SELECT folder_id, name, description
FROM ez_scada.folders_tags
WHERE folder_id = 9
  AND name IN ('discharge_cc_product_detect_lamp', 'discharge_end_product_detect_lamp', 'fan2_lamp', 'fan3_lamp');
