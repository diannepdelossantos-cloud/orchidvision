<<<<<<< HEAD
import React, { useEffect, useState } from 'react';
=======
import React from 'react';
import { useTheme } from '../context/ThemeContext';
>>>>>>> 18952d6fc1c2b3d12afb971a5349766e2889591a
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import AdminDashboardScreen from '../screens/Admin/AdminDashboardScreen';
import AdminUsersScreen from '../screens/Admin/AdminUsersScreen';
import AdminDiseasesNavigator from './AdminDiseasesNavigator';
import AdminDataScreen from '../screens/Admin/Data/AdminDataScreen';
import AdminMonitorScreen from '../screens/Admin/AdminMonitorScreen';
import AdminReportsScreen from '../screens/Admin/AdminReportsScreen';
import * as reportService from '../services/firebase/reportService';

// Content (scan record moderation) is intentionally not a tab — flagged
// scans are handled from the Reports tab instead. The screen itself still
// exists at screens/Admin/AdminContentScreen.js and is reachable by
// uncommenting the Tab.Screen block at the bottom of this file.
// import AdminContentScreen from '../screens/Admin/AdminContentScreen';

const Tab = createBottomTabNavigator();

// Bottom tab bar for the Admin Control Center: Home, Users, Diseases, Data,
// Monitor, and Reports. Each screen builds its own AdminHeader, so tab
// headers stay hidden here.
export default function AdminNavigator() {
<<<<<<< HEAD
  // Live count of reports still needing attention (open + reviewing),
  // shown as the red number on the Reports tab.
  const [openReports, setOpenReports] = useState(0);

  useEffect(() => {
    const unsubscribe = reportService.subscribeToOpenReportCount(setOpenReports, () => {});
    return unsubscribe;
  }, []);
=======
  // Theme colors, so the active tab uses the same green as the user-side
  // tab bar (and follows light/dark mode).
  const { colors } = useTheme();
>>>>>>> 18952d6fc1c2b3d12afb971a5349766e2889591a

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
<<<<<<< HEAD
        // Six tabs is tight on narrow phones — shrink the label and let it
=======
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        // Five tabs is tight on narrow phones — shrink the label and let it
>>>>>>> 18952d6fc1c2b3d12afb971a5349766e2889591a
        // stay on one line rather than wrapping or truncating mid-word.
        tabBarLabelStyle: { fontSize: 10 },
        tabBarAllowFontScaling: false,
      }}
    >
      <Tab.Screen
        name="AdminDashboard"
        component={AdminDashboardScreen}
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="home-outline" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="AdminUsers"
        component={AdminUsersScreen}
        options={{
          title: 'Users',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="people-outline" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="AdminDiseases"
        component={AdminDiseasesNavigator}
        options={{
          title: 'Diseases',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="leaf-outline" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="AdminData"
        component={AdminDataScreen}
        options={{
          title: 'Data',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="server-outline" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="AdminMonitor"
        component={AdminMonitorScreen}
        options={{
          title: 'Monitor',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="pulse-outline" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="AdminReports"
        component={AdminReportsScreen}
        options={{
          title: 'Reports',
          tabBarBadge: openReports > 0 ? openReports : undefined,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="flag-outline" size={size} color={color} />
          ),
        }}
      />

      {/*
      <Tab.Screen
        name="AdminContent"
        component={AdminContentScreen}
        options={{
          title: 'Content',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="images-outline" size={size} color={color} />
          ),
        }}
      />
      */}
    </Tab.Navigator>
  );
}