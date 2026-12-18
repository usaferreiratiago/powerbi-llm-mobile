import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Text, View } from 'react-native';
import { Screen } from '@/components/Screen';
import { Heading, SearchField, Pill, Card } from '@/components/UI';
import { RowItem } from '@/components/RowItem';
import { ledgerApi } from '@/services/ledger-api';
import { useTranslation } from 'react-i18next';

export default function GlossaryScreen(){
 const {t}=useTranslation(); const [search,setSearch]=useState(''); const [filter,setFilter]=useState('All');
 const {data=[]}=useQuery({queryKey:['glossary'],queryFn:ledgerApi.getGlossary});
 const visible=useMemo(()=>data.filter(x=>(x.term.toLowerCase().includes(search.toLowerCase())||x.definition.toLowerCase().includes(search.toLowerCase()))&&(filter==='All'||x.domain===filter)),[data,search,filter]);
 return <Screen><Heading title={t('glossary')} subtitle="Shared business language across your semantic layer."/>
 <SearchField value={search} onChangeText={setSearch} placeholder={t('searchTerms')}/>
 <View style={{flexDirection:'row',gap:8}}>{['All','Sales','Finance','Customers'].map(v=><Pill key={v} active={filter===v} onPress={()=>setFilter(v)}>{v==='All'?t('all'):v}</Pill>)}</View>
 <Card>{visible.map(term=><View key={term.id} style={{gap:4,paddingVertical:8}}><RowItem icon={term.acronym?.slice(0,2)??'Aa'} title={term.term} subtitle={`${term.domain} · ${t('modelsCount',{count:term.models})}`}/><Text style={{fontSize:12,color:'#747986',lineHeight:18,paddingLeft:50}}>{term.definition}</Text></View>)}</Card>
 </Screen>;
}
