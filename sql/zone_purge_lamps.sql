-- 2026-12-01 개별연소 창의 존 퍼지 상태 램프(ZoneBurnerModal.jsx, 규칙은 purgeLamp.js).
-- 존마다 3개(중·완료·준비 순), 존 간격 5: 1존 M110~M112, 2존 M115~M117 … 7존 M140~M142.
-- 연소화면 폴더(7)에 넣는다 — 창이 연소화면의 폴링 값을 같이 쓴다.
INSERT INTO ez_scada.folders_tags (folder_id, name, address, plc_id, description, enabled, type) VALUES
  (7, 'cb_z1_purge_doing_lamp', 'M110', 'global_dreamsteel_mitsubishi', '1존 퍼지 중 램프', 1, 'WORD'),
  (7, 'cb_z1_purge_complete_lamp', 'M111', 'global_dreamsteel_mitsubishi', '1존 퍼지 완료 램프', 1, 'WORD'),
  (7, 'cb_z1_purge_ready_lamp', 'M112', 'global_dreamsteel_mitsubishi', '1존 퍼지 준비 램프', 1, 'WORD'),
  (7, 'cb_z2_purge_doing_lamp', 'M115', 'global_dreamsteel_mitsubishi', '2존 퍼지 중 램프', 1, 'WORD'),
  (7, 'cb_z2_purge_complete_lamp', 'M116', 'global_dreamsteel_mitsubishi', '2존 퍼지 완료 램프', 1, 'WORD'),
  (7, 'cb_z2_purge_ready_lamp', 'M117', 'global_dreamsteel_mitsubishi', '2존 퍼지 준비 램프', 1, 'WORD'),
  (7, 'cb_z3_purge_doing_lamp', 'M120', 'global_dreamsteel_mitsubishi', '3존 퍼지 중 램프', 1, 'WORD'),
  (7, 'cb_z3_purge_complete_lamp', 'M121', 'global_dreamsteel_mitsubishi', '3존 퍼지 완료 램프', 1, 'WORD'),
  (7, 'cb_z3_purge_ready_lamp', 'M122', 'global_dreamsteel_mitsubishi', '3존 퍼지 준비 램프', 1, 'WORD'),
  (7, 'cb_z4_purge_doing_lamp', 'M125', 'global_dreamsteel_mitsubishi', '4존 퍼지 중 램프', 1, 'WORD'),
  (7, 'cb_z4_purge_complete_lamp', 'M126', 'global_dreamsteel_mitsubishi', '4존 퍼지 완료 램프', 1, 'WORD'),
  (7, 'cb_z4_purge_ready_lamp', 'M127', 'global_dreamsteel_mitsubishi', '4존 퍼지 준비 램프', 1, 'WORD'),
  (7, 'cb_z5_purge_doing_lamp', 'M130', 'global_dreamsteel_mitsubishi', '5존 퍼지 중 램프', 1, 'WORD'),
  (7, 'cb_z5_purge_complete_lamp', 'M131', 'global_dreamsteel_mitsubishi', '5존 퍼지 완료 램프', 1, 'WORD'),
  (7, 'cb_z5_purge_ready_lamp', 'M132', 'global_dreamsteel_mitsubishi', '5존 퍼지 준비 램프', 1, 'WORD'),
  (7, 'cb_z6_purge_doing_lamp', 'M135', 'global_dreamsteel_mitsubishi', '6존 퍼지 중 램프', 1, 'WORD'),
  (7, 'cb_z6_purge_complete_lamp', 'M136', 'global_dreamsteel_mitsubishi', '6존 퍼지 완료 램프', 1, 'WORD'),
  (7, 'cb_z6_purge_ready_lamp', 'M137', 'global_dreamsteel_mitsubishi', '6존 퍼지 준비 램프', 1, 'WORD'),
  (7, 'cb_z7_purge_doing_lamp', 'M140', 'global_dreamsteel_mitsubishi', '7존 퍼지 중 램프', 1, 'WORD'),
  (7, 'cb_z7_purge_complete_lamp', 'M141', 'global_dreamsteel_mitsubishi', '7존 퍼지 완료 램프', 1, 'WORD'),
  (7, 'cb_z7_purge_ready_lamp', 'M142', 'global_dreamsteel_mitsubishi', '7존 퍼지 준비 램프', 1, 'WORD');
