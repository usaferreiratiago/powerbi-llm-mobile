import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';
import { Screen } from '@/components/Screen';
import { Heading, SearchField, Pill, Card } from '@/components/UI';
import { RowItem } from '@/components/RowItem';
import { ledgerApi } from '@/services/ledger-api';
import { useTranslation } from 'react-i18next';

export default function ModelsScreen(){
 const {t}=useTranslation(); const router=useRouter(); const [search,setSearch]=useState(''); const [filter,setFilter]=useState('All');
 const {data=[]}=useQuery({queryKey:['models'],queryFn:ledgerApi.getModels});
 const visible=useMemo(()=>data.filter(m=>(m.name.toLowerCase().includes(search.toLowerCase()))&&(filter==='All'||m.platform===filter)),[data,search,filter]);
 return <Screen><Heading title={t('semanticModels')} subtitle="Explore connected BI platforms and semantic layers."/>
 <SearchField value={search} onChangeText={setSearch} placeholder={t('searchModels')}/>
 <View style={{flexDirection:'row',gap:7,flexWrap:'wrap'}}>{['All','Power BI','Tableau','Looker'].map(v=><Pill key={v} active={filter===v} onPress={()=>setFilter(v)}>{v}</Pill>)}</View>
 <Card>{visible.map(m=><RowItem key={m.id} icon="▥" title={m.name} subtitle={`${m.platform} · ${t('lastSync',{time:m.lastSynced})}`} right={`${m.health}%`} onPress={()=>router.push({pathname:'/model/[id]',params:{id:m.id}})}/>)}
 {visible.length===0?<Text>{t('empty')}</Text>:null}</Card>
 </Screen>;
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */