-- 2026-12-02 구동화면 출구 제품감지 표시등 2개(DrivePage.jsx의 PRODUCT_LAMPS).
-- 쿨링챔버 바로 오른쪽 / 출구 롤러 맨 오른쪽. 주소는 임시 M300 — 현장에서 address만 바꾼다.
-- 구동화면 폴더(9)에 넣는다. 입구 제품감지(product_detect_lamp)는 이미 있다.
INSERT INTO ez_scada.folders_tags (folder_id, name, address, plc_id, description, enabled, type) VALUES
  (9, 'discharge_cc_product_detect_lamp', 'M300', 'global_dreamsteel_mitsubishi', '출구 제품감지 램프(쿨링챔버 오른쪽)', 1, 'WORD'),
  (9, 'discharge_end_product_detect_lamp', 'M300', 'global_dreamsteel_mitsubishi', '출구 제품감지 램프(출구 롤러 맨 오른쪽)', 1, 'WORD');
