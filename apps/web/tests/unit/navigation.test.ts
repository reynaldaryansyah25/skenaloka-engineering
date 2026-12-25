import {describe,it,expect} from 'vitest';
import {contextualHash,engineeringRoute,route,studyTopic,studyPath} from '../../src/app/routes';

describe('engineering and public navigation',()=>{
  it('restores the active shift and the appropriate public ML and AI replay',()=>{
    expect(contextualHash('#inteligensi/shift/abc123',true)).toBe('#ringkasan/shift/abc123');
    expect(contextualHash('#inteligensi/lokal',true)).toBe('#eksperimen/shift/durasi');
    expect(contextualHash('#inteligensi',false)).toBe('#eksperimen/durasi');
    expect(contextualHash('#inteligensi/shift/private',false)).toBe('#eksperimen/durasi');
    expect(contextualHash('#ringkasan/automated',true)).toBe('#ringkasan/automated');
    expect(engineeringRoute('#inteligensi/lokal')).toBeUndefined();
    expect(route('#gudang/picking-ml')).toMatchObject({run:'picking-ml',tour:false});
    expect(route('#gudang/pesanan-lengkap')).toMatchObject({run:'pesanan-lengkap',tour:true});
  });
  it('round-trips study links and only recognizes valid private shift identifiers',()=>{
    const id='0123456789abcdef'.repeat(2);
    for(const topic of ['picking','pesanan','transfer','stock','durasi','evidence']){
      expect(studyTopic(studyPath(topic,id))).toBe(topic);
      expect(studyPath(topic,id).includes(id)).toBe(topic==='pesanan');
    }
    expect(engineeringRoute(studyPath('pesanan',id))).toEqual({kind:'shift',studio:false,id});
    expect(engineeringRoute('#eksperimen/pesanan/demo-automated')).toBeUndefined();
    expect(studyTopic('#eksperimen/unknown')).toBe('picking');
  });
  it('uses distinct references for private wave and shift replays',()=>{
    expect(engineeringRoute('#gudang/shift/abc123')).toEqual({kind:'shift',studio:false,id:'abc123'});
    expect(engineeringRoute('#ringkasan/wave/abc123')).toEqual({kind:'wave',studio:false,id:'abc123'});
    expect(engineeringRoute('#eksperimen/shift')).toEqual({kind:'shift',studio:true});
  });
  it('keeps built-in cases separate from saved shifts',()=>{
    expect(engineeringRoute('#gudang/shift')).toBeUndefined();
    expect(route('#gudang/shift').run).toBe('shift');
    expect(engineeringRoute('#gudang/order')).toBeUndefined();
    expect(engineeringRoute('#gudang/shift/..')).toBeUndefined();
  });
});
