const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm')
const assert = require('node:assert/strict'), ts = require('typescript')
const base = path.resolve(__dirname, '../miniprogram')
function evaluate(file, imports = {}, extras = {}) {
 const code = ts.transpileModule(fs.readFileSync(path.join(base,file),'utf8'),{ compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020} }).outputText
 const ctx = { exports:{}, require(name){assert.ok(name in imports, name); return imports[name]}, ...extras }
 vm.runInNewContext(code,ctx); return ctx.exports
}
function deferred(){ let resolve; const promise=new Promise(r=>{resolve=r}); return {promise,resolve} }
function instance(config){
 const p={...config,data:JSON.parse(JSON.stringify(config.data)),setData(patch){for(const [key,value] of Object.entries(patch)){const parts=key.split('.');let target=this.data;for(const part of parts.slice(0,-1))target=target[part];target[parts.at(-1)]=value}}}
 for(const [key,value] of Object.entries(config))if(typeof value==='function')p[key]=value.bind(p)
 return p
}
const model=evaluate('models/court.ts'), sessions=evaluate('models/session.ts')
const service=evaluate('services/session-service.ts',{'../models/session':sessions,'./session-api-service':{}})
const court=(name,lat=null)=>({courtName:name,courtLocation:lat===null?null:{address:name+'地址',latitude:lat,longitude:0,coordinateSystem:'gcj02'}})
const state={isEditing:false,touched:false,resolved:false,settingsStatus:'ready',defaultCourt:court('默认',0),recommendationsStatus:'loading',latestCourt:court('最近',1)}
assert.equal(model.initialCourt(state).source,'default')
assert.equal(model.initialCourt({...state,defaultCourt:court('')}),null)
assert.equal(model.initialCourt({...state,defaultCourt:court(''),recommendationsStatus:'ready'}).source,'latest')
for(const change of [{settingsStatus:'error'},{isEditing:true},{touched:true},{resolved:true}])assert.equal(model.initialCourt({...state,...change}),null)
const copy=model.copyCourt(state.defaultCourt);copy.courtLocation.latitude=5;assert.equal(state.defaultCourt.courtLocation.latitude,0)
assert.equal(model.validateCourt(court('🎾'.repeat(128))), '');assert.ok(model.validateCourt(court('🎾'.repeat(129))))
assert.equal(model.roundCoordinate(-0.00000005),-0.0000001)
assert.equal(model.trimCourtText('\ufeff\u0085　球场　'),'球场')
assert.equal(model.sameCourt(court('同名',1),court('同名',2)),false)
assert.equal(model.sameCourt(court('同名'),court('同名',0)),false)
assert.equal(model.visibleCourts(['A','B','C','D'].map(n=>court(n)),court('B')).length,3)
const shortcuts=model.recentCourtShortcuts([court('默认',0),court('A',1),court('A',1),court('B'),court('C',3),court('D',4)],court('默认',0))
assert.equal(shortcuts.map(c=>c.courtName).join(','),'A,B,C','exclude default, deduplicate, keep three most recent places')
assert.equal(model.recentCourtShortcuts([court('默认')],court('默认',0)).length,0,'manual default must also be excluded')
assert.equal(model.recentCourtShortcuts([],court('默认')).length,0)
let config, map=deferred(), settings=deferred(), recommendations=deferred(), saves=0, modal
const settingsValue={signature:'',defaultCourtName:'默认',defaultCourtLocation:court('默认',0).courtLocation,defaultDurationMinutes:90}
const wxStub={showToast(){},showModal(o){modal=o},navigateBack(){}}
evaluate('pages/session-edit/session-edit.ts',{
 '../../models/court':model,'../../models/session':sessions,
 '../../services/location-service':{chooseCourtLocation:()=>map.promise},
 '../../services/session-api-service':{getCourtRecommendationsFromApi:()=>recommendations.promise},
 '../../services/session-config-service':{},'../../services/racket-api-service':{},'../../services/shoe-api-service':{},
 '../../services/user-settings-service':{getUserSettingsFromApi:()=>settings.promise},
 '../../services/session-service':{...service,saveSessionToApi:async()=>{saves++;throw new Error('offline')}},
},{Page(v){config=v},wx:wxStub})
;(async()=>{
 const p=instance(config);p.data.isPageReady=true;p.data.sessionConfigReady=true
 const a=p.loadUserSettings(),b=p.loadCourtRecommendations()
 recommendations.resolve({latestCourt:court('最近',1),recentCourts:[court('最近',1)]});await b
 assert.equal(p.data.draft.courtName,'')
 p.clearCourt();settings.resolve(settingsValue);await a
 assert.equal(p.data.draft.courtName,'','late defaults must not refill clear')
 assert.equal(p.data.showCourtPicker,false)
 p.chooseRecentShortcut({currentTarget:{dataset:{index:0}}});assert.equal(p.data.draft.courtName,'最近')
 p.openCourtPicker();assert.equal(p.data.showCourtPicker,true)
 p.chooseRecentCourt({currentTarget:{dataset:{index:0}}});assert.equal(p.data.draft.courtLocation.latitude,1)
 assert.equal(p.data.showCourtPicker,false,'selection should close picker')
 p.openCourtPicker();p.onCourtNameInput({detail:{value:'other'}});p.closeCourtPicker()
 assert.equal(p.data.draft.courtName,'最近','cancelling picker must preserve selected court')
 const date=p.data.draft.date, choose=p.chooseCourt();await p.submitSession();assert.equal(saves,0)
 map.resolve({status:'cancelled'});await choose;assert.equal(p.data.draft.courtName,'最近');assert.equal(p.data.draft.date,date)
 p.openCourtPicker();p.onCourtNameInput({detail:{value:'新名称'}});p.confirmCourtName();assert.equal(p.data.draft.courtLocation,null)
 await p.submitSession();assert.equal(saves,1);assert.equal(p.data.saving,false);assert.equal(p.data.draft.courtName,'新名称')
 map=deferred();const late=p.chooseCourt();p.onUnload();map.resolve({status:'selected',court:court('离开后',9)});await late;assert.equal(p.data.draft.courtName,'新名称')
 const edit=instance(config);edit.routeOptions={id:'42'};edit.data.sessionId='42';edit.data.isPageReady=true;edit.data.draft.courtName='原值'
 let reloads=0;edit.loadRouteSession=()=>{reloads++};edit.loadSelectableRackets=()=>{};edit.loadSelectableShoes=()=>{};edit.onShow()
 edit.data.settingsStatus='ready';edit.data.userSettings=settingsValue;edit.tryApplyInitialCourt();assert.equal(reloads,0);assert.equal(edit.data.draft.courtName,'原值')
 let prefsConfig,writes=[],prefsMap=deferred()
 evaluate('pages/settings/settings.ts',{'../../models/court':model,'../../models/session':sessions,'../../services/location-service':{chooseCourtLocation:()=>prefsMap.promise},'../../services/auth-service':{requireLoginPage:()=>false},'../../services/session-config-service':{getSessionConfigFromApi:async()=>({categories:sessions.SESSION_CATEGORY_OPTIONS,subCategoryOptions:sessions.SESSION_SUB_CATEGORY_OPTIONS,matchRanks:[]})},'../../services/session-service':service,'../../services/user-settings-service':{getUserSettingsFromApi:async()=>settingsValue,updateUserSettingsFromApi:async(payload)=>{writes.push(payload);throw new Error('offline')}}},{Page(v){prefsConfig=v},wx:wxStub})
 const pref=instance(prefsConfig);pref.data.defaultCourtName='已保存';pref.data.defaultCourtLocation=court('已保存',0).courtLocation;pref.prepareCourtDraft()
 const prefChoose=pref.chooseSettingsCourt();let refreshes=0;pref.refreshSettings=()=>{refreshes++};pref.onShow();assert.equal(refreshes,0)
 prefsMap.resolve({status:'selected',court:court('待保存',10)});await prefChoose
 assert.equal(pref.data.defaultCourtName,'已保存');assert.equal(pref.data.courtDraft,'待保存')
 await pref.saveCourt();assert.equal(pref.data.showCourtEditor,true);assert.equal(pref.data.defaultCourtName,'已保存');assert.equal(writes[0].defaultCourtLocation.latitude,10)
 pref.clearCourtDraft();await pref.saveCourt();assert.equal(writes[1].defaultCourtName,'');assert.equal(writes[1].defaultCourtLocation,null)
 let native
 const location=evaluate('services/location-service.ts',{'../models/court':model},{wx:{chooseLocation(o){native=o}}})
 let result=location.chooseCourtLocation(null);native.success({name:'A',address:'B',latitude:'0',longitude:'-0.00000005'});assert.equal((await result).court.courtLocation.longitude,-0.0000001)
 result=location.chooseCourtLocation(null);native.success({name:'A',address:'',latitude:'',longitude:'0'});assert.equal((await result).status,'failed')
 result=location.chooseCourtLocation(null);native.fail({errMsg:'chooseLocation:fail cancel'});assert.equal((await result).status,'cancelled')
 const throws=evaluate('services/location-service.ts',{'../models/court':model},{wx:{chooseLocation(){throw new Error('unsupported')}}});assert.equal((await throws.chooseCourtLocation(null)).status,'failed')
 let opened=0
 const denied=evaluate('services/location-service.ts',{'../models/court':model},{wx:{requirePrivacyAuthorize(o){o.fail()},chooseLocation(){opened++}}})
 assert.equal((await denied.chooseCourtLocation(null)).status,'failed');assert.equal(opened,0)
 result=location.chooseCourtLocation(null);native.success({name:'A',address:'',latitude:null,longitude:0});assert.equal((await result).status,'failed')
 const declaration=location.classifyLocationFailure({errno:112,errMsg:'chooseLocation:fail api scope is not declared in the privacy agreement'},'chooseLocation')
 assert.equal(declaration.reason,'configuration');assert.ok(declaration.message.includes('隐私配置'))
 assert.equal(location.classifyLocationFailure({errMsg:'chooseLocation:fail auth deny'},'chooseLocation').reason,'permission')
 assert.equal(location.classifyLocationFailure({errMsg:'chooseLocation:fail system permission denied'},'chooseLocation').reason,'systemLocation')
 let historyRows=[], historyFailure=false, nativeCalls=0, navigation
 const picker=evaluate('services/court-picker-service.ts',{
  '../models/court':model,
  './location-service':{chooseCourtLocation:async()=>{nativeCalls++;return {status:'cancelled'}}},
  './session-api-service':{listSessionsPageRemote:async(params)=>{assert.equal(params.pageSize,3);if(historyFailure)throw Error('offline');return {list:historyRows}}},
 },{wx:{showToast(){},navigateTo(o){navigation=o;o.success({eventChannel:{emit(name,payload){assert.equal(name,'initializeCourts');assert.equal(payload.courts.length,2)}}})}}})
 const aCourt=court('A',1), bCourt=court('B',2)
 assert.equal(picker.recentMapCourts([aCourt,aCourt,court('无坐标'),bCourt]).length,1,'must not fill from fourth record')
 assert.equal(picker.recentMapCourts([aCourt,court('A',2),bCourt]).length,3,'same name different position stays distinct')
 await picker.chooseCourtWithHistory(null);assert.equal(nativeCalls,1)
 historyRows=[aCourt,bCourt];let historyResult=picker.chooseCourtWithHistory(null)
 await new Promise(resolve=>setImmediate(resolve));navigation.events.courtCancelled();assert.equal((await historyResult).status,'cancelled')
 historyResult=picker.chooseCourtWithHistory(null);await new Promise(resolve=>setImmediate(resolve));navigation.events.courtSelected(bCourt)
 assert.equal((await historyResult).court.courtName,'B')
 historyFailure=true;await picker.chooseCourtWithHistory(null);assert.equal(nativeCalls,2)
 let mapPage, channelEvents=[], listeners={}
 const channel={on(name,fn){listeners[name]=fn},emit(name,value){channelEvents.push({name,value})}}
 evaluate('pages/court-map/court-map.ts',{'../../models/court':model,'../../services/location-service':{chooseCourtLocation:async()=>({status:'cancelled'}),showCourtLocationFailure(){}}},
 {Page(v){mapPage=v},wx:{navigateBack(o){page.onUnload();o.success()}}})
 const page=instance(mapPage);page.getOpenerEventChannel=()=>channel;page.onLoad()
 listeners.initializeCourts({courts:[aCourt,bCourt],current:null})
 page.selectMarker({detail:{markerId:1}});page.confirmCourt()
 assert.equal(channelEvents.length,1,'successful navigation must not also cancel')
 assert.equal(channelEvents[0].name,'courtSelected');assert.equal(channelEvents[0].value.courtName,'B')
 const cancelledPage=instance(mapPage);cancelledPage.getOpenerEventChannel=()=>channel;cancelledPage.onUnload()
 assert.equal(channelEvents.at(-1).name,'courtCancelled')
 console.log('Court selection tests passed: priority, async guards, snapshots, map lifecycle, settings rollback')
})().catch(e=>{console.error(e);process.exitCode=1})
