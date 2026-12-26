// pv_text.mjs : the words of the trailer as transparent pictures -> $VID_WORK/pv/<name>.png (2560x1440)
import {WORK,chrome} from './lib.mjs'
const low=s=>`<div style="left:0;right:0;top:862px;text-align:center;font-size:56px;letter-spacing:.34em;text-indent:.34em">${s}</div>`
const T={w1:low('灯を、向こう岸へ。'),w2:low('触れた氷は、凍りついて'),w3:low('もう、離れない。'),w4:low('押す。'),w5:low('渡る。'),w6:low('融かす。'),w7:low('道は、氷でつくる。'),
 t1:`<i></i><div style="left:0;right:0;top:372px;text-align:center;font-size:190px;letter-spacing:.3em;text-indent:.3em;line-height:1.2">復氷</div><div style="left:0;right:0;top:618px;text-align:center;font-size:30px;letter-spacing:.62em;text-indent:.62em">REGELATION</div>`,
 t2:`<div style="left:0;right:0;top:716px;text-align:center;font-size:31px;letter-spacing:.26em;text-indent:.26em">雪と氷の3Dパズル　全34面</div>`}
const b=await chrome(),p=await b.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:4/3})
for(const [n,h] of Object.entries(T)) {await p.setContent(`<style>*{margin:0}body{width:1920px;height:1080px;position:relative;font-family:"Hiragino Mincho ProN";font-weight:300;color:#f6f7f6;text-shadow:0 0 34px #06101a,0 0 12px #06101acc,0 2px 5px #06101a99}div{position:absolute;white-space:nowrap}i{position:absolute;inset:0;background:radial-gradient(ellipse 60% 48% at 50% 50%,#06101a88,#06101a00)}</style>${h}`);await p.screenshot({path:`${WORK}/pv/${n}.png`,omitBackground:true,scale:'device'})}
await b.close()
