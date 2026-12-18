import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { Screen } from '@/components/Screen';
import { Card, Heading, Pill } from '@/components/UI';
import { RowItem } from '@/components/RowItem';
import { ledgerApi } from '@/services/ledger-api';
import { colors } from '@/theme/colors';
import { useTranslation } from 'react-i18next';

export default function ModelDetailScreen(){
 const {id}=useLocalSearchParams<{id:string}>(); const router=useRouter(); const {t}=useTranslation(); const [tab,setTab]=useState('Overview');
 const {data:model}=useQuery({queryKey:['model',id],queryFn:()=>ledgerApi.getModel(id)});
 const m=model;
 return <Screen><Heading title={t('modelExplorer')} subtitle={m?.name??'Semantic model'}/>
 <Card><Text style={s.modelName}>▥  {m?.name??'Sales Analytics'}</Text><Text style={s.muted}>{m?.platform??'Power BI'} · {m?.lastSynced??'2h ago'}</Text></Card>
 <View style={{flexDirection:'row',gap:7}}>{['Overview','Tables','Measures','Relationships'].map(v=><Pill key={v} active={tab===v} onPress={()=>setTab(v)}>{v==='Overview'?t('overviewTab'):v==='Tables'?t('tables'):v==='Measures'?t('measures'):t('relationships')}</Pill>)}</View>
 {tab==='Overview'?<><Heading title="Model Overview"/><View style={s.grid}>{[[m?.tables??24,t('tables')],[m?.measures??156,t('measures')],[m?.dimensions??12,'Dimensions'],[m?.relationships??48,t('relationships')]].map(([v,l])=><Card key={String(l)} style={s.stat}><Text style={s.statValue}>{v}</Text><Text style={s.muted}>{l}</Text></Card>)}</View><Card><Heading title={t('topTables')} right={<Text style={s.link}>See all →</Text>}/><RowItem title="FactSales" subtitle="1.2M rows"/><RowItem title="DimCustomer" subtitle="248K rows"/><RowItem title="DimProduct" subtitle="120K rows"/></Card></>:<Card>{(tab==='Tables'?['FactSales','DimCustomer','DimProduct','DimDate']:tab==='Measures'?['Total Revenue','Total Orders','Average Order Value']:['CustomerKey → CustomerID','OrderDate → DateKey','ProductKey → ProductID']).map(v=><RowItem key={v} title={v} icon={tab==='Tables'?'▦':tab==='Measures'?'∑':'↔'}/>)}</Card>}
 </Screen>;
}
const s=StyleSheet.create({modelName:{fontSize:17,fontWeight:'800',color:colors.ink},muted:{fontSize:12,color:colors.muted},grid:{flexDirection:'row',flexWrap:'wrap',gap:9},stat:{width:'47%',alignItems:'center'},statValue:{fontSize:24,fontWeight:'900',color:colors.ink},link:{color:'#A47B00',fontSize:12}});
