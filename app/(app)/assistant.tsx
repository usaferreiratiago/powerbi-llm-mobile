import { useState } from 'react';
import { ActivityIndicator, Text, TextInput, View, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { Screen } from '@/components/Screen';
import { Card, Heading } from '@/components/UI';
import { ledgerApi } from '@/services/ledger-api';
import { colors } from '@/theme/colors';
import { useTranslation } from 'react-i18next';

type Message={role:'user'|'assistant';content:string};
export default function AssistantScreen(){
 const {t}=useTranslation(); const [input,setInput]=useState(''); const [messages,setMessages]=useState<Message[]>([]);
 const mutation=useMutation({mutationFn:ledgerApi.askAssistant,onSuccess:(answer,question)=>setMessages(v=>[...v,{role:'user',content:question},{role:'assistant',content:answer}]),onError:()=>setMessages(v=>[...v,{role:'assistant',content:t('error')}])});
 const send=()=>{const q=input.trim();if(!q||mutation.isPending)return;setInput('');mutation.mutate(q);};
 return <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined} keyboardVerticalOffset={90}><Screen><Heading title={t('aiAssistant')} subtitle={t('assistantIntro')}/>
 <Card style={{backgroundColor:'#FFF9E7'}}><Text style={s.ai}>✦</Text><Text style={s.msg}>Here are the top 5 products by revenue in 2025:</Text><Text style={s.answer}>1. Cloud Services — $4.8M{"\n"}2. Software Licenses — $3.2M{"\n"}3. Consulting — $2.1M{"\n"}4. Hardware — $1.9M{"\n"}5. Support — $1.4M</Text></Card>
 {messages.map((m,i)=><Card key={i} style={m.role==='user'?s.user:s.bot}><Text style={s.msg}>{m.content}</Text></Card>)}
 {mutation.isPending?<ActivityIndicator color={colors.brandStrong}/>:null}
 </Screen><View style={s.composer}><TextInput value={input} onChangeText={setInput} onSubmitEditing={send} returnKeyType="send" placeholder={t('askQuestion')} style={s.input}/><Text onPress={send} style={s.send}>➤</Text></View></KeyboardAvoidingView>;
}
const s=StyleSheet.create({ai:{fontSize:22,color:'#C39200'},msg:{fontSize:13,lineHeight:20,color:colors.ink},answer:{fontSize:12,lineHeight:22,color:colors.ink},user:{alignSelf:'flex-end',backgroundColor:'#FFF1B8',maxWidth:'88%'},bot:{maxWidth:'95%'},composer:{flexDirection:'row',alignItems:'center',gap:12,padding:14,backgroundColor:'#FFF',borderTopWidth:1,borderTopColor:colors.line},input:{flex:1,height:44,borderRadius:14,backgroundColor:'#F3F3F0',paddingHorizontal:14},send:{backgroundColor:colors.brand,width:42,height:42,textAlign:'center',textAlignVertical:'center',overflow:'hidden',borderRadius:22,fontSize:20,color:colors.ink}});
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */