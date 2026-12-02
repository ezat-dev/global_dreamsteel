-- 2026-12-02 분위기제어 컨트롤 모터 두 대 아래 % 표시칸(AtmospherePage.jsx의 MOTOR_PCT). 표시 전용.
-- 주소는 임시 M300(실주소를 받으면 address만 바꾼다). 분위기제어 폴더는 10.
INSERT INTO ez_scada.folders_tags (folder_id, name, address, plc_id, description, enabled, type) VALUES
  (10, 'add_air_control_motor_pct', 'M300', 'global_dreamsteel_mitsubishi', 'ADDITION BLOWER 컨트롤 모터 %', 1, 'WORD'),
  (10, 'add_gas_control_motor_pct', 'M300', 'global_dreamsteel_mitsubishi', 'ADDITION GAS 컨트롤 모터 %', 1, 'WORD');
