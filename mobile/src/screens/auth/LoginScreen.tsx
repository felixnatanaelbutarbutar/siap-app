import React, { useState, useEffect, useRef } from 'react';
import { View, StyleSheet, KeyboardAvoidingView, Platform, TouchableOpacity, Dimensions, Animated, Image } from 'react-native';
import { TextInput, Text, ActivityIndicator } from 'react-native-paper';
import { useAuthStore } from '../../store/auth.store';
import { initApiBaseUrl } from '../../services/api';

const { width } = Dimensions.get('window');

export const LoginScreen = () => {
  const [nik, setNik] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const { login, isLoading, error } = useAuthStore();

  const logoAnim = useRef(new Animated.Value(0)).current;
  const formAnim = useRef(new Animated.Value(40)).current;
  const formOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    void initApiBaseUrl();
  }, []);

  useEffect(() => {
    Animated.sequence([
      Animated.timing(logoAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
      Animated.parallel([
        Animated.spring(formAnim, { toValue: 0, tension: 60, friction: 8, useNativeDriver: true }),
        Animated.timing(formOpacity, { toValue: 1, duration: 400, useNativeDriver: true }),
      ]),
    ]).start();
  }, [formAnim, formOpacity, logoAnim]);

  const handleLogin = async () => {
    if (!nik || !password) return;
    await login(nik, password);
  };

  return (
    <View style={styles.container}>
      {/* HEADER SECTION (DYNAMIC GREEN) */}
      <Animated.View style={[styles.headerPanel, { opacity: logoAnim }]}>
        <View style={styles.headerContent}>
          <View style={styles.brandRow}>
            <View style={styles.ppjLogoWrap}>
              <Image
                source={require('../../assets/logo-ppj.jpeg')}
                style={styles.ppjLogo}
                resizeMode="cover"
              />
            </View>
            <View style={styles.brandDivider} />
            <Image
              source={require('../../assets/logo-white.png')}
              style={styles.logoImage}
              resizeMode="contain"
            />
          </View>
          <Text style={styles.companyName}>PT PUTERA PERSADA JAYA</Text>
          <Text style={styles.subtitle}>SISTEM INFORMASI ABSENSI &amp; PELAPORAN</Text>
        </View>
        
        {/* 3D WAVE SEPARATOR (Double Wave Illusion via Absolute Circles) */}
        <View style={styles.waveWrapper}>
          <View style={styles.waveBack} />
          <View style={styles.waveFront} />
        </View>
      </Animated.View>

      <KeyboardAvoidingView
        style={styles.formSection}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Animated.View style={[styles.formContainer, { opacity: formOpacity, transform: [{ translateY: formAnim }] }]}>
          <Text style={styles.formTitle}>Masuk ke Akun Anda</Text>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <View style={styles.inputWrapper}>
            <TextInput
              mode="flat"
              label="Nomor Induk Karyawan (NIK)"
              value={nik}
              onChangeText={setNik}
              keyboardType="number-pad"
              style={styles.input}
              underlineColor="transparent"
              activeUnderlineColor="#006e2f"
              textColor="#161d16"
              theme={{ colors: { primary: '#006e2f', background: '#f3fcef', onSurfaceVariant: '#3d4a3d' } }}
            />
          </View>

          <View style={styles.inputWrapper}>
            <TextInput
              mode="flat"
              label="Kata Sandi"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              style={styles.input}
              underlineColor="transparent"
              activeUnderlineColor="#006e2f"
              textColor="#161d16"
              theme={{ colors: { primary: '#006e2f', background: '#f3fcef', onSurfaceVariant: '#3d4a3d' } }}
              right={
                <TextInput.Icon 
                  icon={showPassword ? 'eye-off' : 'eye'} 
                  onPress={() => setShowPassword(!showPassword)}
                  color="#515f74"
                />
              }
            />
          </View>

          <TouchableOpacity
            style={[styles.buttonPrimary, (!nik || !password) && styles.buttonDisabled]}
            onPress={handleLogin}
            disabled={!nik || !password || isLoading}
            activeOpacity={0.75}
          >
            {isLoading ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.buttonText}>MASUK</Text>
            )}
          </TouchableOpacity>

          <View style={styles.footerBrand}>
            <Text style={styles.footerBrandText}>PT Putera Persada Jaya</Text>
            <Text style={styles.footerDomainText}>puterapersadajaya.co.id</Text>
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  headerPanel: {
    backgroundColor: '#006e2f',
    height: '38%',
    justifyContent: 'center',
    position: 'relative',
    zIndex: 1,
  },
  headerContent: {
    paddingHorizontal: 28,
    marginTop: -24,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  ppjLogoWrap: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#ffffff',
    padding: 3,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
  },
  ppjLogo: {
    width: 78,
    height: 78,
    borderRadius: 39,
  },
  brandDivider: {
    width: 1,
    height: 52,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  logoImage: {
    width: 150,
    height: 50,
    alignSelf: 'flex-start',
  },
  companyName: {
    fontSize: 15,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: 0.8,
    marginTop: 14,
  },
  subtitle: {
    fontSize: 11,
    fontWeight: '600',
    color: '#b7f5c8',
    letterSpacing: 1,
    marginTop: 4,
  },
  waveWrapper: {
    position: 'absolute',
    bottom: 0,
    width: '100%',
    height: 60,
    overflow: 'hidden',
  },
  waveBack: {
    position: 'absolute',
    bottom: -30,
    left: -50,
    width: width * 1.5,
    height: 100,
    backgroundColor: '#4ae176',
    borderTopRightRadius: 200,
    borderTopLeftRadius: 100,
    transform: [{ rotate: '-5deg' }],
    opacity: 0.5,
  },
  waveFront: {
    position: 'absolute',
    bottom: -40,
    left: -20,
    width: width * 1.5,
    height: 100,
    backgroundColor: '#ffffff',
    borderTopRightRadius: 200,
    borderTopLeftRadius: 150,
    transform: [{ rotate: '3deg' }],
  },
  formSection: {
    flex: 1,
    backgroundColor: '#ffffff',
    paddingHorizontal: 32,
    paddingTop: 16,
    justifyContent: 'center',
    paddingBottom: 24,
    zIndex: 2,
  },
  formContainer: {
    flex: 1,
  },
  formTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#161d16',
    marginBottom: 24,
    letterSpacing: -0.5,
  },
  inputWrapper: {
    marginBottom: 16,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#f3fcef',
    borderWidth: 1,
    borderColor: '#dce5d9',
  },
  input: {
    backgroundColor: 'transparent',
    fontSize: 16,
    height: 60,
    paddingHorizontal: 8,
  },
  buttonPrimary: {
    backgroundColor: '#006e2f',
    borderRadius: 12,
    height: 56,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 20,
    elevation: 3,
    shadowColor: '#006e2f',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
  },
  buttonDisabled: {
    backgroundColor: '#bccbb9',
    elevation: 0,
    shadowOpacity: 0,
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 1,
  },
  footerBrand: {
    marginTop: 28,
    alignItems: 'center',
  },
  footerBrandText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#3d4a3d',
  },
  footerDomainText: {
    fontSize: 12,
    color: '#6e7c6e',
    marginTop: 2,
  },
  errorText: {
    color: '#ba1a1a',
    marginBottom: 16,
    fontWeight: '600',
    fontSize: 14,
    backgroundColor: '#ffdad6',
    padding: 12,
    borderRadius: 8,
    overflow: 'hidden',
  },
});
