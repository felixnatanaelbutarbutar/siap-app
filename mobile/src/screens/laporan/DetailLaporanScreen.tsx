import React, { useState } from 'react';
import { View, Text, ScrollView, Image, Modal, TouchableOpacity, TextInput, Alert, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { api } from '../../services/api';
import { reportProof } from '../../services/device';
import { colors, ui, Action, EmptyState, StatusBadge } from '../../ui';
import { getFileUrl } from '../../utils/url';

export const DetailLaporanScreen = () => {
  const route = useRoute<any>();
  const laporanId = route.params?.laporanId;
  const client = useQueryClient();
  const [photo, setPhoto] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [judul, setJudul] = useState('');
  const [deskripsi, setDeskripsi] = useState('');

  const query = useQuery({
    queryKey: ['laporan', laporanId],
    queryFn: async () => (await api.get(`/laporan/${laporanId}`)).data.data,
    enabled: !!laporanId,
  });

  const update = useMutation({
    retry: 0,
    mutationFn: async (data: any) => {
      const proof = await reportProof('LAPORAN_UPDATE');
      return (await api.put(`/laporan/${laporanId}`, data, {
        headers: { 'X-Device-Proof': proof.header },
      })).data.data;
    },
    onSuccess: () => {
      setEditing(false);
      client.invalidateQueries({ queryKey: ['laporan'] });
    },
    onError: (e: any) => Alert.alert('Belum tersimpan', e.response?.data?.message || e.message || 'Periksa koneksi lalu coba lagi.'),
  });

  if (query.isPending) {
    return (
      <View style={[ui.page, { justifyContent: 'center' }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (query.isError || !query.data) {
    return (
      <View style={[ui.page, ui.body]}>
        <EmptyState title="Laporan belum dapat dimuat" body="Periksa koneksi atau coba kembali beberapa saat lagi." onRetry={() => query.refetch()} />
      </View>
    );
  }

  const r = query.data;
  const stamp = (date: string) => new Date(date).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  return (
    <KeyboardAvoidingView style={ui.page} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={ui.body} keyboardShouldPersistTaps="handled">
        <StatusBadge status={r.status} />
        <Text style={ui.title}>{r.judul}</Text>
        <Text style={ui.muted}>{r.kategori?.replace(/_/g, ' ')} · {stamp(r.created_at)}</Text>

        <View style={[ui.card, { gap: 10 }]}>
          <Text style={ui.section}>Catatan lapangan</Text>
          <Text style={ui.text}>{r.deskripsi}</Text>
        </View>

        {!!r.foto_urls?.length && (
          <View style={[ui.card, { gap: 12 }]}>
            <Text style={ui.section}>Dokumentasi</Text>
            <Text style={ui.muted}>Ketuk foto untuk melihat lebih dekat.</Text>
            <ScrollView horizontal contentContainerStyle={{ gap: 12 }}>
              {r.foto_urls.map((rawUrl: string, idx: number) => {
                const targetUrl = getFileUrl(rawUrl) || rawUrl;
                return (
                  <TouchableOpacity key={idx} accessibilityLabel="Perbesar dokumentasi" onPress={() => setPhoto(targetUrl)}>
                    <Image source={{ uri: targetUrl }} style={{ width: 220, height: 180, borderRadius: 16, backgroundColor: colors.mint }} />
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        <View style={[ui.card, { gap: 16 }]}>
          <Text style={ui.section}>Perjalanan laporan</Text>
          <View style={ui.row}>
            <Icon name="pencil-circle-outline" size={24} color={colors.primary} />
            <View>
              <Text style={ui.text}>Catatan dibuat</Text>
              <Text style={ui.muted}>{stamp(r.created_at)}</Text>
            </View>
          </View>
          <View style={ui.row}>
            <Icon name={r.status === 'DRAFT' ? 'clock-outline' : 'check-circle-outline'} size={24} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={ui.text}>
                {r.status === 'DRAFT' ? 'Belum dikirim ke admin' : r.status === 'SUBMITTED' ? 'Menunggu tinjauan admin' : 'Sudah ditinjau admin'}
              </Text>
              <Text style={ui.muted}>
                {r.status === 'DRAFT'
                  ? 'Lengkapi draft sebelum dikirim.'
                  : r.status === 'SUBMITTED'
                  ? 'Status akan berubah setelah admin melakukan review.'
                  : `Pembaruan terakhir ${stamp(r.updated_at)}`}
              </Text>
            </View>
          </View>
        </View>

        {!!r.komentar_admin && (
          <View style={[ui.card, { backgroundColor: '#FFF5DE', borderColor: '#EDDFBD' }]}>
            <Text style={ui.section}>Catatan dari admin</Text>
            <Text style={[ui.text, { marginTop: 8 }]}>{r.komentar_admin}</Text>
          </View>
        )}

        {r.status === 'DRAFT' && (
          <>
            <Action
              label="Edit isi draft"
              icon="pencil-outline"
              secondary
              onPress={() => {
                setJudul(r.judul);
                setDeskripsi(r.deskripsi);
                setEditing(true);
              }}
            />
            <Action
              label="Kirim ke admin"
              icon="send-outline"
              loading={update.isPending}
              onPress={() =>
                Alert.alert('Kirim laporan?', 'Setelah dikirim, isi laporan tidak dapat diedit.', [
                  { text: 'Periksa lagi', style: 'cancel' },
                  { text: 'Kirim', onPress: () => update.mutate({ status: 'SUBMITTED' }) },
                ])
              }
            />
          </>
        )}
      </ScrollView>

      <Modal visible={!!photo} transparent onRequestClose={() => setPhoto(null)}>
        <View style={{ flex: 1, backgroundColor: '#10221F', padding: 24 }}>
          <TouchableOpacity onPress={() => setPhoto(null)} style={{ padding: 12, minHeight: 48, alignSelf: 'flex-end' }} accessibilityLabel="Tutup foto">
            <Icon name="close" color="white" size={28} />
          </TouchableOpacity>
          {photo && (
            <ScrollView contentContainerStyle={{ flexGrow: 1 }} maximumZoomScale={3} minimumZoomScale={1}>
              <Image source={{ uri: photo }} resizeMode="contain" style={{ flex: 1, minHeight: 420 }} />
            </ScrollView>
          )}
        </View>
      </Modal>

      <Modal
        visible={editing}
        animationType="slide"
        onRequestClose={() => {
          if (!update.isPending) setEditing(false);
        }}
      >
        <KeyboardAvoidingView style={ui.page} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScrollView contentContainerStyle={ui.body} keyboardShouldPersistTaps="handled">
            <Text style={ui.title}>Rapikan draft</Text>
            <TextInput value={judul} onChangeText={setJudul} style={ui.input} accessibilityLabel="Judul draft" />
            <TextInput
              value={deskripsi}
              onChangeText={setDeskripsi}
              multiline
              textAlignVertical="top"
              style={[ui.input, { minHeight: 180 }]}
              accessibilityLabel="Deskripsi draft"
            />
            <Action
              label="Simpan perubahan"
              loading={update.isPending}
              disabled={judul.trim().length < 5 || deskripsi.trim().length < 10}
              onPress={() => update.mutate({ judul: judul.trim(), deskripsi: deskripsi.trim() })}
            />
            <Action label="Batal" secondary disabled={update.isPending} onPress={() => setEditing(false)} />
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAvoidingView>
  );
};
