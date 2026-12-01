import Ionicons from '@expo/vector-icons/Ionicons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import AccountScreen from '../screens/admin/AccountScreen';
import AdminDashboardScreen from '../screens/admin/AdminDashboardScreen';
import AuditLogScreen from '../screens/admin/AuditLogScreen';
import ClassDetailScreen from '../screens/admin/ClassDetailScreen';
import ClassListScreen from '../screens/admin/ClassListScreen';
import ExamDetailScreen from '../screens/admin/ExamDetailScreen';
import ExamEditScreen from '../screens/admin/ExamEditScreen';
import ExamImportScreen from '../screens/admin/ExamImportScreen';
import ExamListScreen from '../screens/admin/ExamListScreen';
import ExamSettingsScreen from '../screens/admin/ExamSettingsScreen';
import QuestionListScreen from '../screens/admin/QuestionListScreen';
import RoundEditScreen from '../screens/admin/RoundEditScreen';
import SeasonsScreen from '../screens/admin/SeasonsScreen';
import UserDetailScreen from '../screens/admin/UserDetailScreen';
import UsersScreen from '../screens/admin/UsersScreen';
import { colors } from '../theme';
import type { AdminStackParamList, AdminTabParamList } from './types';

const Tab = createBottomTabNavigator<AdminTabParamList>();
const Stack = createNativeStackNavigator<AdminStackParamList>();

const tabIcons: Record<
  keyof AdminTabParamList,
  [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap]
> = {
  Overview: ['stats-chart', 'stats-chart-outline'],
  Users: ['people', 'people-outline'],
  Seasons: ['trophy', 'trophy-outline'],
  Exams: ['document-text', 'document-text-outline'],
  Account: ['person-circle', 'person-circle-outline'],
};

const headerOptions = {
  headerStyle: { backgroundColor: colors.surface },
  headerTitleStyle: { fontWeight: '700' as const, color: colors.text },
  headerShadowVisible: false,
  headerTintColor: colors.primary,
  headerBackTitle: 'Quay lại',
};

/* Màn dùng chung với giáo viên nhận kiểu navigation của TeacherStack (tập con của AdminStack). */
const shared = (c: unknown) => c as React.ComponentType<any>;

function Tabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        ...headerOptions,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        tabBarStyle: { borderTopColor: colors.border },
        tabBarIcon: ({ focused, color, size }) => (
          <Ionicons name={tabIcons[route.name][focused ? 0 : 1]} size={size - 2} color={color} />
        ),
      })}
    >
      <Tab.Screen
        name="Overview"
        component={AdminDashboardScreen}
        options={{ title: 'Tổng quan' }}
      />
      <Tab.Screen name="Users" component={UsersScreen} options={{ title: 'Người dùng' }} />
      <Tab.Screen name="Seasons" component={SeasonsScreen} options={{ title: 'Đợt thi' }} />
      <Tab.Screen name="Exams" component={shared(ExamListScreen)} options={{ title: 'Đề thi' }} />
      <Tab.Screen name="Account" component={AccountScreen} options={{ title: 'Tài khoản' }} />
    </Tab.Navigator>
  );
}

/** Giao diện quản trị viên: 5 tab + các màn chi tiết (dùng lại màn đề / lớp / câu hỏi của giáo viên). */
export default function AdminNavigator() {
  return (
    <Stack.Navigator screenOptions={headerOptions}>
      <Stack.Screen
        name="Tabs"
        component={Tabs}
        options={{ headerShown: false, title: 'Quay lại' }}
      />
      <Stack.Screen
        name="UserDetail"
        component={UserDetailScreen}
        options={({ route }) => ({ title: route.params.name ?? 'Tài khoản' })}
      />
      <Stack.Screen
        name="RoundEdit"
        component={RoundEditScreen}
        options={{ title: 'Sửa vòng thi' }}
      />
      <Stack.Screen
        name="AuditLog"
        component={AuditLogScreen}
        options={{ title: 'Nhật ký thao tác' }}
      />
      <Stack.Screen
        name="ClassList"
        component={shared(ClassListScreen)}
        options={{ title: 'Lớp học' }}
      />
      <Stack.Screen
        name="QuestionList"
        component={shared(QuestionListScreen)}
        options={{ title: 'Ngân hàng câu hỏi' }}
      />
      <Stack.Screen
        name="ExamImport"
        component={shared(ExamImportScreen)}
        options={{ title: 'Soạn đề mới' }}
      />
      <Stack.Screen
        name="ExamDetail"
        component={shared(ExamDetailScreen)}
        options={{ title: 'Chi tiết đề' }}
      />
      <Stack.Screen
        name="ClassDetail"
        component={shared(ClassDetailScreen)}
        options={({ route }) => ({ title: route.params.name ?? 'Lớp học' })}
      />
      <Stack.Screen
        name="ExamEdit"
        component={shared(ExamEditScreen)}
        options={{ title: 'Sửa câu hỏi' }}
      />
      <Stack.Screen
        name="ExamSettings"
        component={shared(ExamSettingsScreen)}
        options={{ title: 'Cài đặt đề' }}
      />
    </Stack.Navigator>
  );
}
