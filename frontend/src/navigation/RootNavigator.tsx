import { NavigationContainer } from '@react-navigation/native';
import LoadingView from '../components/LoadingView';
import { useAuth } from '../hooks/useAuth';
import PendingApprovalScreen from '../screens/auth/PendingApprovalScreen';
import AdminNavigator from './AdminNavigator';
import TeacherNavigator from './TeacherNavigator';
import AuthStack from './AuthStack';
import UserTabs from './UserTabs';

/** Chọn nhánh điều hướng theo trạng thái đăng nhập, user.role và user.status (giáo viên chờ duyệt). */
export default function RootNavigator() {
  const { status, user } = useAuth();

  if (status === 'loading') return <LoadingView />;

  return (
    <NavigationContainer
      documentTitle={{
        formatter: (options, route) => options?.title ?? route?.name ?? 'MeMeStudy',
      }}
    >
      {status !== 'authenticated' || !user ? (
        <AuthStack />
      ) : user.role === 'ADMIN' ? (
        <AdminNavigator />
      ) : user.role === 'TEACHER' && user.status === 'PENDING' ? (
        <PendingApprovalScreen />
      ) : user.role === 'TEACHER' ? (
        <TeacherNavigator />
      ) : (
        <UserTabs />
      )}
    </NavigationContainer>
  );
}
