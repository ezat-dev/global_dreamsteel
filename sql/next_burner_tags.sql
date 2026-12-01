-- 2026-12-01 연소화면 '다음 버너' 번호 칸(CombustionPage.jsx). 존마다 하나 — 위아래 줄이 같은 값을 보여 준다.
-- 주소는 임시 M300(실주소를 받으면 address만 바꾼다).
INSERT INTO ez_scada.folders_tags (folder_id, name, address, plc_id, description, enabled, type) VALUES
  (7, 'cb_z1_next_burner', 'M300', 'global_dreamsteel_mitsubishi', '1존 다음 버너 번호', 1, 'WORD'),
  (7, 'cb_z2_next_burner', 'M300', 'global_dreamsteel_mitsubishi', '2존 다음 버너 번호', 1, 'WORD'),
  (7, 'cb_z3_next_burner', 'M300', 'global_dreamsteel_mitsubishi', '3존 다음 버너 번호', 1, 'WORD'),
  (7, 'cb_z4_next_burner', 'M300', 'global_dreamsteel_mitsubishi', '4존 다음 버너 번호', 1, 'WORD'),
  (7, 'cb_z5_next_burner', 'M300', 'global_dreamsteel_mitsubishi', '5존 다음 버너 번호', 1, 'WORD'),
  (7, 'cb_z6_next_burner', 'M300', 'global_dreamsteel_mitsubishi', '6존 다음 버너 번호', 1, 'WORD'),
  (7, 'cb_z7_next_burner', 'M300', 'global_dreamsteel_mitsubishi', '7존 다음 버너 번호', 1, 'WORD');
