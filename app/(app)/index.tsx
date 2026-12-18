import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Text, View, StyleSheet, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { Brand } from '@/components/Brand';
import { Card, Heading, Metric } from '@/components/UI';
import { Screen } from '@/components/Screen';
import { RowItem } from '@/components/RowItem';
import { ledgerApi } from '@/services/ledger-api';
import { colors } from '@/theme/colors';

export default function DashboardScreen(){
 const {t}=useTranslation(); const router=useRouter(); const {data}=useQuery({queryKey:['dashboard'],queryFn:()=>ledgerApi.getDashboard()});
 const d=data??{semanticModels:12,measures:248,glossaryTerms:86,pendingImprovements:14,modelHealth:92};
 return <Screen><View style={s.top}><Brand compact/><View style={s.online}><View style={s.dot}/><Text style={s.onlineText}>{t('online')}</Text></View></View>
 <Heading title={t('welcome',{name:'Tiago Henrique'})} subtitle={t('overview')}/>
 <View style={s.metrics}><Metric icon="▣" label={t('semanticModels')} value={d.semanticModels}/><Metric icon="▥" label={t('measures')} value={d.measures}/><Metric icon="♧" label={t('glossaryTerms')} value={d.glossaryTerms}/></View>
 <Card><View style={s.healthHead}><Text style={s.section}>{t('modelHealth')}</Text><Text style={s.health}>{d.modelHealth}% <Text style={s.up}>↑ +2%</Text></Text></View><View style={s.track}><View style={[s.fill,{width:`${d.modelHealth}%`}]}/></View></Card>
 <Card><View style={s.sectionHead}><Text style={s.section}>{t('recentActivity')}</Text><Text style={s.link}>{t('seeAll')} →</Text></View>
 <RowItem icon="✦" title="AI suggested 3 measure improvements" subtitle="2h ago"/><RowItem icon="＋" title={'New glossary term added “Customer Lifetime Value”'} subtitle="3h ago"/><RowItem icon="▣" title="Model synced from Power BI" subtitle="4h ago"/>
 </Card>
 <Pressable onPress={()=>router.push('/(app)/improvements')}><Card style={s.suggestion}><Text style={s.suggestTitle}>{t('aiSuggestions')}</Text><Text style={s.suggestDesc}>You have {d.pendingImprovements} recommendations to review.  →</Text></Card></Pressable>
 </Screen>;
}
const s=StyleSheet.create({top:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},online:{flexDirection:'row',gap:6,alignItems:'center',backgroundColor:'#E8F7EF',padding:8,borderRadius:30},dot:{width:7,height:7,borderRadius:4,backgroundColor:colors.success},onlineText:{fontSize:9,color:colors.success,fontWeight:'700'},metrics:{flexDirection:'row',gap:8},healthHead:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},section:{fontSize:15,fontWeight:'800',color:colors.ink},health:{fontSize:25,fontWeight:'900',color:colors.ink},up:{fontSize:12,color:colors.success},track:{height:8,backgroundColor:'#F2F1E9',borderRadius:9,overflow:'hidden'},fill:{height:8,backgroundColor:colors.brand,borderRadius:9},sectionHead:{flexDirection:'row',justifyContent:'space-between'},link:{fontSize:12,color:'#A47B00',fontWeight:'700'},suggestion:{backgroundColor:'#FFF6D5'},suggestTitle:{fontSize:15,fontWeight:'800',color:colors.ink},suggestDesc:{fontSize:12,color:colors.muted}});
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */