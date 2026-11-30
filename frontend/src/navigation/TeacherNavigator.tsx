import Ionicons from '@expo/vector-icons/Ionicons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import AccountScreen from '../screens/admin/AccountScreen';
import ClassDetailScreen from '../screens/admin/ClassDetailScreen';
import ClassListScreen from '../screens/admin/ClassListScreen';
import DashboardScreen from '../screens/admin/DashboardScreen';
import ExamDetailScreen from '../screens/admin/ExamDetailScreen';
import ExamEditScreen from '../screens/admin/ExamEditScreen';
import ExamImportScreen from '../screens/admin/ExamImportScreen';
import ExamListScreen from '../screens/admin/ExamListScreen';
import ExamSettingsScreen from '../screens/admin/ExamSettingsScreen';
import QuestionListScreen from '../screens/admin/QuestionListScreen';
import { colors } from '../theme';
import type { TeacherStackParamList, TeacherTabParamList } from './types';

const Tab = createBottomTabNavigator<TeacherTabParamList>();
const Stack = createNativeStackNavigator<TeacherStackParamList>();

/** Icon nét mảnh (Ionicons) — giao diện giáo viên tối giản, không dùng emoji như phía học sinh. */
const tabIcons: Record<
  keyof TeacherTabParamList,
  [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap]
> = {
  Overview: ['grid', 'grid-outline'],
  Exams: ['document-text', 'document-text-outline'],
  Classes: ['people', 'people-outline'],
  Questions: ['list', 'list-outline'],
  Account: ['person-circle', 'person-circle-outline'],
};

/** Header phẳng: nền trắng, chữ đậm vừa, đường kẻ mảnh. */
const headerOptions = {
  headerStyle: { backgroundColor: colors.surface },
  headerTitleStyle: { fontWeight: '700' as const, color: colors.text },
  headerShadowVisible: false,
  headerTintColor: colors.primary,
  headerBackTitle: 'Quay lại',
};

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
      <Tab.Screen name="Overview" component={DashboardScreen} options={{ title: 'Tổng quan' }} />
      <Tab.Screen name="Exams" component={ExamListScreen} options={{ title: 'Đề thi' }} />
      <Tab.Screen name="Classes" component={ClassListScreen} options={{ title: 'Lớp' }} />
      <Tab.Screen name="Questions" component={QuestionListScreen} options={{ title: 'Câu hỏi' }} />
      <Tab.Screen name="Account" component={AccountScreen} options={{ title: 'Tài khoản' }} />
    </Tab.Navigator>
  );
}

/** Giao diện giáo viên / quản trị: tab chính + màn soạn đề, chi tiết đề mở đè lên tab. */
export default function TeacherNavigator() {
  return (
    <Stack.Navigator screenOptions={headerOptions}>
      <Stack.Screen
        name="Tabs"
        component={Tabs}
        options={{ headerShown: false, title: 'Quay lại' }}
      />
      <Stack.Screen
        name="ExamImport"
        component={ExamImportScreen}
        options={{ title: 'Soạn đề mới' }}
      />
      <Stack.Screen
        name="ExamDetail"
        component={ExamDetailScreen}
        options={{ title: 'Chi tiết đề' }}
      />
      <Stack.Screen
        name="ClassDetail"
        component={ClassDetailScreen}
        options={({ route }) => ({ title: route.params.name ?? 'Lớp học' })}
      />
      <Stack.Screen name="ExamEdit" component={ExamEditScreen} options={{ title: 'Sửa câu hỏi' }} />
      <Stack.Screen
        name="ExamSettings"
        component={ExamSettingsScreen}
        options={{ title: 'Cài đặt đề' }}
      />
    </Stack.Navigator>
  );
}
