import test from 'node:test'
import assert from 'node:assert/strict'
import {Writable} from 'node:stream'
import {read,write,defaults} from '../src/game/storage.js'
import {serve,range} from '../tools/serve.js'

test('storage tolerates malformed records and denied access',()=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  let value='invalid JSON'
  try {
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
      getItem(key){assert.equal(key,'fukuhyo.v1');return value},
      setItem(key,v){assert.equal(key,'fukuhyo.v1');value=v}
    }})
    assert.deepEqual(read([]).settings,defaults)
    write({done:['a','a','b'],paths:{a:'RUX',b:123,c:'UL'},settings:{scale:0,master:'1',reduced:true},last:'d'})
    const data=read(['a','c'])
    assert.deepEqual(data.done,['a'])
    assert.deepEqual({...data.paths},{c:'UL'})
    assert.deepEqual(data.settings,{...defaults,reduced:true})
    assert.equal(data.last,null)
    Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('denied')}})
    write(data)
    assert.deepEqual(read([]).settings,defaults)
  } finally {
    if(descriptor) Object.defineProperty(globalThis,'localStorage',descriptor)
    else delete globalThis.localStorage
  }
})

test('static handler serves byte ranges and correct MIME without opening a socket',async()=>{
  assert.deepEqual(range('bytes=3-',10),[3,9])
  assert.deepEqual(range('bytes=-3',10),[7,9])
  assert.equal(range('bytes=11-20',10),null)
  async function request(url,header,method='GET') {
    const headers={},body=[]
    const response=new Writable({write(chunk,_,done){body.push(chunk);done()}})
    response.setHeader=(k,v)=>headers[k]=v
    response.writeHead=(code,extra)=>{
      response.code=code;Object.assign(headers,extra);return response
    }
    await serve({method,url,headers:{range:header}},response)
    return {code:response.code,body:Buffer.concat(body),headers}
  }
  const partial=await request('/audio/footstep_snow_000.m4a','bytes=4-7')
  assert.equal(partial.code,206)
  assert.equal(partial.body.toString(),'ftyp')
  assert.equal(partial.headers['Content-Type'],'audio/mp4')
  const head=await request('/src/game/main.js',null,'HEAD')
  assert.match(head.headers['Content-Type'],/^text\/javascript/)
  assert.equal(head.body.length,0)
  assert.equal((await request('/','bytes=-0')).code,416)
  assert.equal((await request('/.git/config')).code,404)
})

test('progress on a board that has changed is let go without locking the way',()=>{
  const before=globalThis.localStorage
  const store={'fukuhyo.v1':JSON.stringify({done:['a','b'],paths:{b:'RU',c:'L'},boards:{a:'1',b:'2',c:'3'},last:'c'})}
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>store[k],setItem(){}}})
  try {
    const d=read(['a','b','c'],{a:'1',b:'X',c:'3'})
    assert.deepEqual(d.done,['a']);assert.equal(d.open,2);assert.equal(d.paths.b,undefined);assert.equal(d.paths.c,'L');assert.equal(d.last,'c')
  } finally {Object.defineProperty(globalThis,'localStorage',{configurable:true,value:before})}
})
