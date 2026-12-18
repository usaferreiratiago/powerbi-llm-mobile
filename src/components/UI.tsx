import type { PropsWithChildren, ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors } from '@/src/theme/colors';
import { radius } from '@/src/theme/spacing';

export function Heading({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return <View style={s.heading}><View style={{flex:1,gap:4}}><Text style={s.h1}>{title}</Text>{subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}</View>{right}</View>;
}
export function Card({ children, style }: PropsWithChildren<{ style?: object }>) { return <View style={[s.card, style]}>{children}</View>; }
export function Metric({ label, value, icon, tint = colors.brandSoft }: { label:string; value:string|number; icon:string; tint?:string }) {
  return <View style={s.metric}><View style={[s.metricIcon,{backgroundColor:tint}]}><Text style={{fontSize:18}}>{icon}</Text></View><Text style={s.metricValue}>{value}</Text><Text style={s.metricLabel}>{label}</Text></View>;
}
export function ActionButton({ title, onPress, variant='primary', loading=false }: {title:string;onPress:()=>void;variant?:'primary'|'secondary'|'danger';loading?:boolean}) {
  return <Pressable onPress={onPress} style={[s.button,variant==='secondary'&&s.secondary,variant==='danger'&&s.danger]}>{loading?<ActivityIndicator color={variant==='primary'?colors.ink:colors.ink}/>:<Text style={s.buttonText}>{title}</Text>}</Pressable>;
}
export function SearchField({ value, onChangeText, placeholder }: {value:string;onChangeText:(v:string)=>void;placeholder:string}) {
  return <View style={s.search}><Text style={{fontSize:17,color:colors.muted}}>⌕</Text><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.subtle} style={s.searchInput}/></View>;
}
export function Pill({ children, active=false, onPress }: PropsWithChildren<{active?:boolean;onPress?:()=>void}>) {
  return <Pressable onPress={onPress} style={[s.pill,active&&s.pillActive]}><Text style={[s.pillText,active&&s.pillTextActive]}>{children}</Text></Pressable>;
}
const s=StyleSheet.create({
 heading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},h1:{fontSize:25,fontWeight:'800',color:colors.ink,letterSpacing:-0.7},subtitle:{fontSize:13,color:colors.muted,lineHeight:19},
 card:{backgroundColor:colors.surface,borderRadius:radius.lg,padding:16,borderWidth:1,borderColor:'#F0F0ED',gap:12},
 metric:{flex:1,minWidth:85,backgroundColor:colors.surface,borderRadius:16,padding:12,gap:6,borderWidth:1,borderColor:'#F1F0EA'},
 metricIcon:{width:34,height:34,borderRadius:11,alignItems:'center',justifyContent:'center'},metricValue:{fontSize:23,fontWeight:'800',color:colors.ink},metricLabel:{fontSize:11,color:colors.muted,lineHeight:15},
 button:{minHeight:48,borderRadius:15,backgroundColor:colors.brand,alignItems:'center',justifyContent:'center',paddingHorizontal:18},
 secondary:{backgroundColor:colors.brandPale,borderWidth:1,borderColor:'#F2D66C'},danger:{backgroundColor:colors.dangerSoft},buttonText:{fontWeight:'800',color:colors.ink,fontSize:14},
 search:{height:46,borderRadius:14,backgroundColor:'#F0F1F2',paddingHorizontal:14,flexDirection:'row',alignItems:'center',gap:9},searchInput:{flex:1,fontSize:14,color:colors.ink},
 pill:{paddingHorizontal:14,paddingVertical:8,borderRadius:999,backgroundColor:'#F1F2F3'},pillActive:{backgroundColor:colors.brand},pillText:{fontSize:12,fontWeight:'700',color:colors.ink},pillTextActive:{color:'#352900'}
});
