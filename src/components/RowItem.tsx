import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/src/theme/colors';
export function RowItem({title,subtitle,icon='▦',right,onPress}: {title:string;subtitle?:string;icon?:string;right?:string;onPress?:()=>void}) {
 return <Pressable onPress={onPress} style={s.row}><View style={s.icon}><Text style={{fontSize:17,color:'#8A6900'}}>{icon}</Text></View><View style={{flex:1,gap:4}}><Text style={s.title}>{title}</Text>{subtitle?<Text style={s.sub}>{subtitle}</Text>:null}</View>{right?<Text style={s.right}>{right}</Text>:<Text style={s.chevron}>›</Text>}</Pressable>;
}
const s=StyleSheet.create({row:{flexDirection:'row',alignItems:'center',gap:12,paddingVertical:10},icon:{width:38,height:38,borderRadius:12,backgroundColor:colors.brandSoft,alignItems:'center',justifyContent:'center'},title:{fontSize:14,fontWeight:'700',color:colors.ink},sub:{fontSize:11,color:colors.muted},right:{fontSize:11,color:colors.muted},chevron:{fontSize:24,color:colors.muted}});
