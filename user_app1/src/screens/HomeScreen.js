import React from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { styles } from './HomeScreen.styles';

import Header from '../components/Header';
import Greeting from '../components/Greeting';
import SearchBar from '../components/SearchBar';
import ServiceGrid from '../components/ServiceGrid';
import PromoBanner from '../components/PromoBanner';
import FavoriteDriverForm from '../components/FavoriteDriverForm';
import RecentTripCard from '../components/RecentTripCard';
import { useAuth } from '../context/AuthContext';

const HomeScreen = () => {
  const { profile } = useAuth();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <Header />

        {/* Greeting */}
        <Greeting name={profile?.full_name || 'bạn'} />

        {/* Search */}
        <SearchBar />

        {/* Main services */}
        <ServiceGrid />

        {/* Promotion */}
        <PromoBanner />

        {/* Favourite driver */}
        <FavoriteDriverForm />

        {/* Recent trip */}
        <RecentTripCard />
      </ScrollView>
    </SafeAreaView>
  );
};

export default HomeScreen;