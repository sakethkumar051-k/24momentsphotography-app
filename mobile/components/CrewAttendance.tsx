import React, { useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Modal, ScrollView, StyleSheet, ActivityIndicator, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { callFn } from '../lib/callFn';
import { useAuth } from '../hooks/useAuth';
import { COLORS } from '../constants';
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
    } catch(e) {setError(e instanceof Error?e.message:'Could not save. Try again.');} finally {setBusy(false);}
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
  return <View style={styles.strip}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open attendance and leave" onPress={()=>{setOpen(true);void attendance.refetch();}} style={styles.stripInfo}>
      <Ionicons name="time-outline" size={14} color="#A1A1AC" />
      <Text style={styles.muted} numberOfLines={1}>{status} · Attendance & leave</Text>
    </TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={workDayLabel} disabled={!attendance.data||busy} onPress={confirmWorkDay} style={[styles.stripAction,(!attendance.data||busy)&&{opacity:0.5}]}>
      {busy ? <ActivityIndicator size="small" color={COLORS.gold}/> : <Text style={styles.stripActionText}>{workDayLabel}</Text>}
    </TouchableOpacity>
    {!!error&&!open&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <Modal visible={open} animationType="slide" onRequestClose={()=>setOpen(false)}>
      <SafeAreaView style={styles.modal}>
        <View style={styles.modalHeader}><Text style={styles.heading}>Attendance & leave</Text><TouchableOpacity accessibilityRole="button" onPress={()=>setOpen(false)} style={styles.close}><Text style={styles.title}>Close</Text></TouchableOpacity></View>
        <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':'height'}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.muted}>Record when your work day starts and ends. This is separate from signing in and from starting a job.</Text>
          {attendance.isPending&&<ActivityIndicator color={COLORS.gold}/>}
          {attendance.isError&&<><Text style={styles.error}>Could not load your attendance.</Text><OutlineButton title="Try again" onPress={()=>void attendance.refetch()}/></>}
          {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {attendance.data&&<>
            <Text style={styles.heading}>{active?'Work day in progress':'Work day not started'}</Text>
            <Text style={styles.muted}>Started: {dateTime(attendance.data.state.clockedInAt)}{`\n`}Ended: {dateTime(attendance.data.state.clockedOutAt)}</Text>
            <GoldButton title={workDayLabel} disabled={busy} loading={busy} onPress={confirmWorkDay}/>
            <Text style={styles.heading}>Request leave</Text>
            <Text style={styles.muted}>First day</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={start?`Leave start date, ${prettyDay(start)}`:'Choose leave start date'} disabled={busy} onPress={()=>setPicker(picker==='start'?null:'start')} style={[styles.input,styles.dateButton]}>
              <Text style={start?styles.inputText:styles.placeholder}>{start?prettyDay(start):'Choose a date'}</Text>
              <Ionicons name="calendar-outline" size={18} color={COLORS.gold} />
            </TouchableOpacity>
            {picker==='start'&&<DateTimePicker value={fromYmd(start)} mode="date" minimumDate={new Date()} themeVariant="dark" accentColor={COLORS.gold} display={Platform.OS==='ios'?'inline':'default'} onChange={(_e,picked)=>{if(Platform.OS!=='ios')setPicker(null);if(picked){const v=toYmd(picked);setStart(v);if(!end||end<v)setEnd(v);}}}/>}
            <Text style={styles.muted}>Last day</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={end?`Leave end date, ${prettyDay(end)}`:'Choose leave end date'} disabled={busy} onPress={()=>setPicker(picker==='end'?null:'end')} style={[styles.input,styles.dateButton]}>
              <Text style={end?styles.inputText:styles.placeholder}>{end?prettyDay(end):'Choose a date'}</Text>
              <Ionicons name="calendar-outline" size={18} color={COLORS.gold} />
            </TouchableOpacity>
            {picker==='end'&&<DateTimePicker value={fromYmd(end||start)} mode="date" minimumDate={start?fromYmd(start):new Date()} themeVariant="dark" accentColor={COLORS.gold} display={Platform.OS==='ios'?'inline':'default'} onChange={(_e,picked)=>{if(Platform.OS!=='ios')setPicker(null);if(picked)setEnd(toYmd(picked));}}/>}
            {picker&&Platform.OS==='ios'&&<OutlineButton title="Done choosing date" onPress={()=>setPicker(null)}/>}
            <Text style={styles.muted}>Reason</Text><TextInput accessibilityLabel="Leave reason" style={[styles.input,styles.inputText,{minHeight:80,textAlignVertical:'top'}]} placeholder="Reason for leave" placeholderTextColor="#777" value={reason} onChangeText={setReason} maxLength={500} multiline editable={!busy}/>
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
    </Modal>
  </View>;
}
const styles=StyleSheet.create({
 strip:{flexDirection:'row',flexWrap:'wrap',gap:8,alignItems:'center',paddingHorizontal:20,paddingVertical:6,borderBottomWidth:1,borderBottomColor:'#29292f',backgroundColor:'#141418'},
 stripInfo:{flex:1,minHeight:40,flexDirection:'row',alignItems:'center',gap:6},
 stripAction:{minHeight:36,paddingHorizontal:12,borderRadius:18,borderWidth:1,borderColor:'#383840',justifyContent:'center'},
 stripActionText:{color:'#C9A84C',fontSize:12,fontWeight:'600'},
 title:{color:'#F5F2EA',fontSize:14,fontWeight:'600'},muted:{color:'#A1A1AC',fontSize:12,lineHeight:18,flexShrink:1},error:{color:'#fca5a5',fontSize:13,width:'100%'},
 modal:{flex:1,backgroundColor:'#101014'},modalHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:20,paddingVertical:10},heading:{color:'#C9A84C',fontSize:18,fontWeight:'600',marginTop:10},close:{padding:12,minHeight:44},content:{padding:20,paddingBottom:50,gap:12},input:{borderWidth:1,borderColor:'#383840',backgroundColor:'#1c1c22',borderRadius:10,padding:12,minHeight:48},inputText:{color:'#F5F2EA',fontSize:16},placeholder:{color:'#777',fontSize:16},dateButton:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},record:{padding:12,borderRadius:10,backgroundColor:'#1c1c22',gap:5},
});
