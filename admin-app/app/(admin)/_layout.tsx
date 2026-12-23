import React from 'react'
import { Tabs, Redirect } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useAdminAuth } from '@/context/AdminAuthContext'
import { colors } from '@/theme/colors'

export default function AdminTabsLayout() {
  const { adminKey, loading } = useAdminAuth()

  if (!loading && !adminKey) return <Redirect href="/login" />

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.neutralMid,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, height: 64, paddingBottom: 10, paddingTop: 8 },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700', marginTop: 2 },
        tabBarItemStyle: { paddingHorizontal: 0 },
      }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{ title: 'Today', tabBarIcon: ({ color, size }) => <Ionicons name="home-outline" color={color} size={size} /> }}
      />
      <Tabs.Screen
        name="pickups"
        options={{ title: 'Moves', tabBarIcon: ({ color, size }) => <Ionicons name="bus-outline" color={color} size={size} /> }}
      />
      <Tabs.Screen
        name="inquiries"
        options={{ title: 'Leads', tabBarIcon: ({ color, size }) => <Ionicons name="chatbubbles-outline" color={color} size={size} /> }}
      />
      <Tabs.Screen
        name="payments"
        options={{ title: 'Payments', tabBarIcon: ({ color, size }) => <Ionicons name="wallet-outline" color={color} size={size} /> }}
      />
      <Tabs.Screen
        name="lrs"
        options={{ title: 'LR', tabBarIcon: ({ color, size }) => <Ionicons name="document-text-outline" color={color} size={size} /> }}
      />
      <Tabs.Screen
        name="bookings"
        options={{ href: null }}
      />
      <Tabs.Screen
        name="invoices"
        options={{ href: null }}
      />
      <Tabs.Screen
        name="customers"
        options={{ href: null }}
      />
      <Tabs.Screen
        name="profile"
        options={{ href: null, title: 'Profile' }}
      />
    </Tabs>
  )
}
