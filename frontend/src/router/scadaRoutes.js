import MainPage from '../pages/scada/MainPage';
import DrivePage from '../pages/scada/DrivePage';
import CombustionPage from '../pages/scada/CombustionPage';
import TempPage from '../pages/scada/TempPage';
import AutoHeatPage from '../pages/scada/AutoHeatPage';
import AtmospherePage from '../pages/scada/AtmospherePage';
import TrendPage from '../pages/scada/TrendPage';
import AlarmPage from '../pages/scada/AlarmPage';
import AlarmHistPage from '../pages/scada/AlarmHistPage';
import AlarmNowPage from '../pages/scada/AlarmNowPage';
import EngineeringPage from '../pages/scada/EngineeringPage';
import LogPage from '../pages/scada/LogPage';

// ScadaLayout(상단 제목바 + 하단 메뉴바) 하위에서 렌더링되는 화면 목록.
// path는 루트('/') 기준 상대 경로이고, constants/scadaMenu.js의 절대 경로와 짝을 이룬다.
//
// key: constants/scadaMenu.js의 같은 화면 key와 반드시 같아야 한다. App.jsx가 이 key로
// RequireScreen을 감싸서 권한(0 없음 / 1 조회 / 2 제어)을 확인한다. 로그·엔지니어링도
// 다른 화면과 같은 길로 막힌다(기본 권한이 없음이라 열어 준 사람만 들어온다) —
// 권한 판정은 AuthContext 한 곳에 모여 있다.
const scadaRoutes = [
  { index: true, key: 'main', element: MainPage },
  { path: 'drive', key: 'drive', element: DrivePage },
  { path: 'combustion', key: 'combustion', element: CombustionPage },
  { path: 'temp', key: 'temp', element: TempPage },
  { path: 'autoHeat', key: 'autoHeat', element: AutoHeatPage },
  { path: 'atmosphere', key: 'atmosphere', element: AtmospherePage },
  { path: 'trend', key: 'trend', element: TrendPage },
  { path: 'alarm', key: 'alarm', element: AlarmPage },
  { path: 'alarmNow', key: 'alarmNow', element: AlarmNowPage },
  { path: 'alarmHistory', key: 'alarmHistory', element: AlarmHistPage },
  { path: 'engineering', key: 'engineering', element: EngineeringPage },
  { path: 'log', key: 'log', element: LogPage },
];

export default scadaRoutes;
