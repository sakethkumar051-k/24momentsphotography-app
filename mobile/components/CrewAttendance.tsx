import React, { useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Modal, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { callFn } from '../lib/callFn';
import { useAuth } from '../hooks/useAuth';
import { COLORS } from '../constants';
import { GoldButton, OutlineButton } from './ui';

type Shift = { id?: string; clockedInAt?: string; clockedOutAt?: string | null };
type Leave = { id: string; start: string; end: string; reason: string; status: string };
type Attendance = { state: Shift; shifts: Shift[]; leaves: Leave[] };
const requestId = () => `r_${Date.now()}_${Math.random().toString(36).slice(2,12)}`;
const dateTime = (v?:string|null) => v ? new Date(v).toLocaleString() : '—';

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
      if(action==='leave'){setStart('');setEnd('');setReason('');}
      await qc.invalidateQueries({queryKey:['self-attendance',userDoc?.uid]});
    } catch(e) {setError(e instanceof Error?e.message:'Could not save. Try again.');} finally {setBusy(false);}
  }
  return <View style={styles.strip}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open attendance and leave" onPress={()=>{setOpen(true);void attendance.refetch();}} style={{flex:1,minHeight:44,justifyContent:'center'}}>
      <Text style={styles.title}>Attendance & leave</Text>
      <Text style={styles.muted}>{attendance.isPending?'Loading…':attendance.isError?'Tap to retry':active?'Clocked in':'Clocked out'} · View history</Text>
    </TouchableOpacity>
    <GoldButton size="md" title={active?'Clock out':'Clock in'} disabled={!attendance.data||busy} loading={busy} onPress={()=>void submit(active?'out':'in')}/>
    {!!error&&!open&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <Modal visible={open} animationType="slide" onRequestClose={()=>setOpen(false)}>
      <SafeAreaView style={styles.modal}>
        <View style={styles.modalHeader}><Text style={styles.heading}>Attendance & leave</Text><TouchableOpacity accessibilityRole="button" onPress={()=>setOpen(false)} style={styles.close}><Text style={styles.title}>Close</Text></TouchableOpacity></View>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.muted}>Record your working hours here. Account sign-in is separate from clocking in.</Text>
          {attendance.isPending&&<ActivityIndicator color={COLORS.gold}/>}
          {attendance.isError&&<><Text style={styles.error}>Could not load your attendance.</Text><OutlineButton title="Try again" onPress={()=>void attendance.refetch()}/></>}
          {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {attendance.data&&<>
            <Text style={styles.heading}>{active?'Currently clocked in':'Currently clocked out'}</Text>
            <Text style={styles.muted}>In: {dateTime(attendance.data.state.clockedInAt)}{`\n`}Out: {dateTime(attendance.data.state.clockedOutAt)}</Text>
            <GoldButton title={active?'Clock out':'Clock in'} disabled={busy} loading={busy} onPress={()=>void submit(active?'out':'in')}/>
            <Text style={styles.heading}>Request leave</Text>
            <Text style={styles.muted}>Start date (YYYY-MM-DD)</Text><TextInput accessibilityLabel="Leave start date" style={styles.input} placeholder="2026-11-01" placeholderTextColor="#777" value={start} onChangeText={setStart} maxLength={10} autoCapitalize="none" editable={!busy}/>
            <Text style={styles.muted}>End date (YYYY-MM-DD)</Text><TextInput accessibilityLabel="Leave end date" style={styles.input} placeholder="2026-11-02" placeholderTextColor="#777" value={end} onChangeText={setEnd} maxLength={10} autoCapitalize="none" editable={!busy}/>
            <Text style={styles.muted}>Reason</Text><TextInput accessibilityLabel="Leave reason" style={[styles.input,{minHeight:80,textAlignVertical:'top'}]} placeholder="Reason for leave" placeholderTextColor="#777" value={reason} onChangeText={setReason} maxLength={500} multiline editable={!busy}/>
            <OutlineButton title="Send leave request" disabled={busy||!start||!end||!reason.trim()} onPress={()=>void submit('leave')}/>
            <Text style={styles.heading}>Your leave requests</Text>
            {!attendance.data.leaves.length&&<Text style={styles.muted}>No leave requested yet.</Text>}
            {[...attendance.data.leaves].sort((a,b)=>b.start.localeCompare(a.start)).map(l=><View key={l.id} style={styles.record}><Text style={styles.title}>{l.start} – {l.end} · {l.status}</Text><Text style={styles.muted}>{l.reason}</Text></View>)}
            <Text style={styles.heading}>Recent shifts</Text>
            {!attendance.data.shifts.length&&<Text style={styles.muted}>Your shifts will appear after clocking in.</Text>}
            {attendance.data.shifts.map((s,i)=><View key={s.id??i} style={styles.record}><Text style={styles.title}>In: {dateTime(s.clockedInAt)}</Text><Text style={styles.muted}>Out: {dateTime(s.clockedOutAt)}</Text></View>)}
          </>}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  </View>;
}
const styles=StyleSheet.create({
 strip:{flexDirection:'row',flexWrap:'wrap',gap:10,alignItems:'center',paddingHorizontal:20,paddingVertical:10,borderBottomWidth:1,borderBottomColor:'#29292f',backgroundColor:'#141418'},
 title:{color:'#F5F2EA',fontSize:14,fontWeight:'600'},muted:{color:'#A1A1AC',fontSize:12,lineHeight:18},error:{color:'#fca5a5',fontSize:13,width:'100%'},
 modal:{flex:1,backgroundColor:'#101014'},modalHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:20,paddingVertical:10},heading:{color:'#C9A84C',fontSize:18,fontWeight:'600',marginTop:10},close:{padding:12,minHeight:44},content:{padding:20,paddingBottom:50,gap:12},input:{borderWidth:1,borderColor:'#383840',backgroundColor:'#1c1c22',borderRadius:10,padding:12,color:'#F5F2EA',fontSize:16,minHeight:48},record:{padding:12,borderRadius:10,backgroundColor:'#1c1c22',gap:5},
});
