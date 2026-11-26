import React, { useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Modal, ScrollView, StyleSheet, ActivityIndicator, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { callFn, userErrorMessage } from '../lib/callFn';
import { useAuth } from '../hooks/useAuth';
import { COLORS, FONTS, MAX_FONT_SCALE } from '../constants';
import { GoldButton, OutlineButton } from './ui';

type Shift = { id?: string; clockedInAt?: string; clockedOutAt?: string | null };
type Leave = { id: string; start: string; end: string; reason: string; status: string };
type Attendance = { state: Shift; shifts: Shift[]; leaves: Leave[] };
const requestId = () => `r_${Date.now()}_${Math.random().toString(36).slice(2,12)}`;
const dateTime = (v?:string|null) => v ? new Date(v).toLocaleString() : '—';
const toYmd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromYmd = (v: string) => (v ? new Date(`${v}T12:00:00`) : new Date());
const prettyDay = (v: string) => fromYmd(v).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
const LEAVE_STATUS: Record<string, string> = { pending: 'Waiting for approval', approved: 'Approved', rejected: 'Declined', declined: 'Declined' };

/** Self-service only. This endpoint returns no payroll or other members' records. */
export default function CrewAttendance() {
  const { userDoc } = useAuth();
  const qc = useQueryClient();
  const [open,setOpen] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [start,setStart] = useState('');
  const [end,setEnd] = useState('');
  const [reason,setReason] = useState('');
  const [picker,setPicker] = useState<'start'|'end'|null>(null);
  const pending = useRef<{key:string;id:string}|null>(null);
  const attendance = useQuery({queryKey:['self-attendance',userDoc?.uid],queryFn:()=>callFn<Attendance>('studioAttendance',{action:'list'}),enabled:!!userDoc?.uid,staleTime:30_000});
  const active = !!attendance.data?.state.clockedInAt && !attendance.data.state.clockedOutAt;
  async function submit(action:'in'|'out'|'leave') {
    if(busy)return;
    const details = action==='leave' ? {start,end,reason:reason.trim()} : {};
    const key = JSON.stringify({action,...details});
    if(!pending.current || pending.current.key!==key)pending.current={key,id:requestId()};
    setBusy(true);setError('');
    try {
      await callFn('studioAttendance',{action,requestId:pending.current.id,...details});
      pending.current=null;
      if(action==='leave'){setStart('');setEnd('');setReason('');Alert.alert('Leave requested','The studio will review your request.');}
      await qc.invalidateQueries({queryKey:['self-attendance',userDoc?.uid]});
    } catch(e) {setError(userErrorMessage(e,'Could not save. Try again.'));} finally {setBusy(false);}
  }
  function confirmWorkDay() {
    const ending = active;
    Alert.alert(
      ending ? 'End your work day?' : 'Start your work day?',
      ending
        ? 'This records the time you finished working today.'
        : 'This records when you started working. It is separate from starting a job.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: ending ? 'End work day' : 'Start work day', onPress: () => void submit(ending ? 'out' : 'in') },
      ],
    );
  }
  const workDayLabel = active ? 'End work day' : 'Start work day';
  const status = attendance.isPending ? 'Loading…' : attendance.isError ? 'Tap to retry' : active ? `Work day started ${attendance.data?.state.clockedInAt ? new Date(attendance.data.state.clockedInAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''}`.trim() : 'Work day not started';
  return <View style={styles.stripWrap}>
    <View style={styles.strip}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open attendance and leave" onPress={()=>{setOpen(true);void attendance.refetch();}} style={styles.stripInfo}>
      <View style={[styles.stateDot,{backgroundColor:active?COLORS.success:COLORS.textTertiary}]} />
      <Text style={styles.stripText} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>{status}</Text>
      <Ionicons name="chevron-forward" size={14} color={COLORS.textTertiary} />
    </TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={workDayLabel} disabled={!attendance.data||busy} onPress={confirmWorkDay} style={[styles.stripAction,(!attendance.data||busy)&&{opacity:0.5}]}>
      {busy ? <ActivityIndicator size="small" color={COLORS.accent}/> : <Text style={styles.stripActionText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{active?'End day':'Start day'}</Text>}
    </TouchableOpacity>
    </View>
    {!!error&&!open&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <Modal visible={open} animationType="slide" onRequestClose={()=>setOpen(false)}>
      {/* A Modal is its own native window, so it needs its own inset provider
          or content slides under the notch and status bar. */}
      <SafeAreaProvider>
      <SafeAreaView style={styles.modal}>
        <View style={styles.modalHeader}><Text style={styles.modalTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>Attendance & leave</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={()=>setOpen(false)} style={styles.close}><Ionicons name="close" size={22} color={COLORS.textPrimary} /></TouchableOpacity></View>
        <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':'height'}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.muted}>Record when your work day starts and ends. This is separate from signing in and from starting a job.</Text>
          {attendance.isPending&&<ActivityIndicator color={COLORS.accent}/>}
          {attendance.isError&&<><Text style={styles.error}>Could not load your attendance.</Text><OutlineButton title="Try again" onPress={()=>void attendance.refetch()}/></>}
          {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {attendance.data&&<>
            <View style={styles.card}>
              <View style={styles.cardHead}><View style={[styles.stateDot,{backgroundColor:active?COLORS.success:COLORS.textTertiary}]} /><Text style={styles.cardTitle}>{active?'Work day in progress':'Work day not started'}</Text></View>
              <Text style={styles.muted}>{active ? `Started at ${dateTime(attendance.data.state.clockedInAt)}` : attendance.data.state.clockedOutAt ? `Last work day ended ${dateTime(attendance.data.state.clockedOutAt)}` : 'Tap Start work day when you begin.'}</Text>
              <GoldButton title={workDayLabel} disabled={busy} loading={busy} onPress={confirmWorkDay} style={{marginTop:8}}/>
            </View>
            <Text style={styles.heading}>Request leave</Text>
            <Text style={styles.label}>First day</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={start?`Leave start date, ${prettyDay(start)}`:'Choose leave start date'} disabled={busy} onPress={()=>setPicker(picker==='start'?null:'start')} style={[styles.input,styles.dateButton]}>
              <Text style={start?styles.inputText:styles.placeholder}>{start?prettyDay(start):'Choose a date'}</Text>
              <Ionicons name="calendar-outline" size={18} color={COLORS.textSecondary} />
            </TouchableOpacity>
            {picker==='start'&&<DateTimePicker value={fromYmd(start)} mode="date" minimumDate={new Date()} themeVariant="dark" accentColor={COLORS.accent} display={Platform.OS==='ios'?'inline':'default'} onChange={(_e,picked)=>{if(Platform.OS!=='ios')setPicker(null);if(picked){const v=toYmd(picked);setStart(v);if(!end||end<v)setEnd(v);}}}/>}
            <Text style={styles.label}>Last day</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={end?`Leave end date, ${prettyDay(end)}`:'Choose leave end date'} disabled={busy} onPress={()=>setPicker(picker==='end'?null:'end')} style={[styles.input,styles.dateButton]}>
              <Text style={end?styles.inputText:styles.placeholder}>{end?prettyDay(end):'Choose a date'}</Text>
              <Ionicons name="calendar-outline" size={18} color={COLORS.textSecondary} />
            </TouchableOpacity>
            {picker==='end'&&<DateTimePicker value={fromYmd(end||start)} mode="date" minimumDate={start?fromYmd(start):new Date()} themeVariant="dark" accentColor={COLORS.accent} display={Platform.OS==='ios'?'inline':'default'} onChange={(_e,picked)=>{if(Platform.OS!=='ios')setPicker(null);if(picked)setEnd(toYmd(picked));}}/>}
            {picker&&Platform.OS==='ios'&&<OutlineButton title="Done choosing date" onPress={()=>setPicker(null)}/>}
            <Text style={styles.label}>Reason</Text><TextInput accessibilityLabel="Leave reason" style={[styles.input,styles.inputText,{minHeight:80,textAlignVertical:'top'}]} placeholder="Reason for leave" placeholderTextColor={COLORS.textTertiary} value={reason} onChangeText={setReason} maxLength={500} multiline editable={!busy}/>
            <OutlineButton title="Send leave request" disabled={busy||!start||!end||!reason.trim()} onPress={()=>void submit('leave')}/>
            <Text style={styles.heading}>Your leave requests</Text>
            {!attendance.data.leaves.length&&<Text style={styles.muted}>No leave requested yet.</Text>}
            {[...attendance.data.leaves].sort((a,b)=>b.start.localeCompare(a.start)).map(l=><View key={l.id} style={styles.record}><Text style={styles.title}>{prettyDay(l.start)}{l.end!==l.start?` – ${prettyDay(l.end)}`:''}</Text><Text style={styles.muted}>{LEAVE_STATUS[l.status]??l.status} · {l.reason}</Text></View>)}
            <Text style={styles.heading}>Recent work days</Text>
            {!attendance.data.shifts.length&&<Text style={styles.muted}>Your work days will appear after you start one.</Text>}
            {attendance.data.shifts.map((s,i)=><View key={s.id??i} style={styles.record}><Text style={styles.title}>Started: {dateTime(s.clockedInAt)}</Text><Text style={styles.muted}>Ended: {dateTime(s.clockedOutAt)}</Text></View>)}
          </>}
        </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  </View>;
}
const styles=StyleSheet.create({
 stripWrap:{paddingHorizontal:20,gap:6},
 // Slim and quiet: one tonal row, not a banner.
 strip:{flexDirection:'row',alignItems:'center',gap:8,paddingLeft:16,paddingRight:6,minHeight:52,borderRadius:16,backgroundColor:COLORS.bgCard,borderWidth:StyleSheet.hairlineWidth,borderColor:COLORS.border},
 stripInfo:{flex:1,minHeight:48,flexDirection:'row',alignItems:'center',gap:8},
 stateDot:{width:8,height:8,borderRadius:4},
 stripText:{color:COLORS.textSecondary,fontSize:14,fontFamily:FONTS.bodyMedium,flexShrink:1},
 stripAction:{minHeight:40,paddingHorizontal:14,borderRadius:12,backgroundColor:COLORS.bgElevated,justifyContent:'center'},
 stripActionText:{color:COLORS.textPrimary,fontSize:14,fontFamily:FONTS.bodySemiBold},
 title:{color:COLORS.textPrimary,fontSize:15,fontFamily:FONTS.bodySemiBold},
 muted:{color:COLORS.textSecondary,fontSize:14,lineHeight:20,fontFamily:FONTS.body,flexShrink:1},
 label:{color:COLORS.textSecondary,fontSize:13.5,fontFamily:FONTS.bodyMedium,marginBottom:-4},
 error:{color:COLORS.error,fontSize:13.5,fontFamily:FONTS.bodyMedium,width:'100%'},
 modal:{flex:1,backgroundColor:COLORS.bg},
 modalHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingLeft:20,paddingRight:12,paddingVertical:8},
 modalTitle:{color:COLORS.textPrimary,fontSize:24,fontFamily:FONTS.heading,letterSpacing:-0.4},
 heading:{color:COLORS.textPrimary,fontSize:18,fontFamily:FONTS.headingMedium,marginTop:16},
 close:{width:48,height:48,borderRadius:24,backgroundColor:COLORS.bgElevated,alignItems:'center',justifyContent:'center'},
 content:{padding:20,paddingBottom:50,gap:12},
 card:{padding:18,borderRadius:20,backgroundColor:COLORS.bgCard,borderWidth:StyleSheet.hairlineWidth,borderColor:COLORS.border,gap:6},
 cardHead:{flexDirection:'row',alignItems:'center',gap:8},
 cardTitle:{color:COLORS.textPrimary,fontSize:17,fontFamily:FONTS.headingMedium},
 input:{backgroundColor:COLORS.bgElevated,borderRadius:14,padding:14,minHeight:52},
 inputText:{color:COLORS.textPrimary,fontSize:16,fontFamily:FONTS.body},
 placeholder:{color:COLORS.textTertiary,fontSize:16,fontFamily:FONTS.body},
 dateButton:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
 record:{padding:16,borderRadius:16,backgroundColor:COLORS.bgCard,borderWidth:StyleSheet.hairlineWidth,borderColor:COLORS.border,gap:4},
});
