'use strict';
const assert = require('node:assert/strict');
require('../docs/web/subtitles.js');
const {clean,parse,serialize,resize} = globalThis.Subtitles;
const vtt = '\uFEFFWEBVTT\r\n\r\nNOTE author\r\nignored\r\n\r\n' +
  'cue1\r\n00:00.025 --> 00:01.100 align:center\r\n<i>Voz</i> &amp; música\r\n' +
  'más cerca\r\n\r\n00:00:02.201 --> 00:00:08.005\r\n¡Ahora!';
const captions = parse(vtt,4);
assert.deepEqual(captions.items,[
  {start:.025,end:1.1,text:'Voz & música\nmás cerca'},
  {start:2.201,end:4,text:'¡Ahora!'}
]);
for(const ext of ['srt','vtt'])assert.deepEqual(parse(serialize(captions,ext),4),captions);
assert.equal(parse('WEBVTT\n\nInvalid file',30),null);
assert.equal(parse('1\n00:39:05,000 --> 00:39:15,000\nLate',20),null);
assert.equal(clean({items:[{start:'1',end:4,text:'bad'}]},6),null);
const cue=(start,end,text)=>({start,end,text});
const data=clean({style:'untrusted',position:'<script>',highlight:'yes',unknown:5,items:[
  cue(3,5,'luego'),{...cue(-1,4,'antes'),unknown:'!'},cue(7,NaN,'no'),cue(1,2,'overlap')
]},10);
assert.deepEqual(data,{style:'night',position:'bottom',highlight:false,items:[cue(0,4,'antes'),cue(4,5,'luego')]});
const cap={main:'Título',enabled:false,subtitles:{...data,items:[
  cue(2,4,'A'),cue(7,8,'B'),cue(12,18,'C'),cue(22,25,'D'),cue(27,30,'E')
]}};
const short=resize(cap,30,15);
assert.equal(short.main,'Título');
assert.equal(short.enabled,false);
assert.deepEqual(short.subtitles.items,[cue(2,4,'A'),cue(7,7.8,'B'),cue(7.8,10,'D'),cue(12,15,'E')]);
assert.deepEqual(resize(short,15,30).subtitles.items,[cue(2,4,'A'),cue(7,7.8,'B'),cue(22.8,25,'D'),cue(27,30,'E')]);
assert.deepEqual(resize(cap,30,30),cap);
assert.equal(cap.subtitles.items.length,5);
console.log('Subtitles · VTT/SRT, sanitization and duration mapping OK');
