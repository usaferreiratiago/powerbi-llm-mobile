import { View, Text, StyleSheet } from 'react-native';
import { colors } from '@/src/theme/colors';
export function Brand({ compact = false }: { compact?: boolean }) {
  return <View style={styles.wrap}><View style={styles.mark}><View style={[styles.bar, styles.b1]} /><View style={[styles.bar, styles.b2]} /><View style={[styles.bar, styles.b3]} /></View><Text style={[styles.name, compact && styles.small]}>Ledger</Text></View>;
}
const styles = StyleSheet.create({
  wrap:{flexDirection:'row',alignItems:'center',gap:9},mark:{width:30,height:30,flexDirection:'row',alignItems:'flex-end',gap:3},
  bar:{width:7,borderRadius:3,backgroundColor:colors.brandStrong},b1:{height:14},b2:{height:22},b3:{height:29},
  name:{fontSize:22,fontWeight:'800',color:colors.ink,letterSpacing:-0.7},small:{fontSize:18}
});
