import type { MissionDefinition } from './mission-framework.ts';

/* Design metadata only: none is released or grants rewards until a trusted playable implementation exists. */
export const CAMPAIGN_SLOTS = 100;
export const MISSION_DESIGNS: readonly MissionDefinition[] = [
  {number:1,title:'THE LAST WITNESS',description:'Trace a hidden signal, identify the witness and extract the evidence.',chapter:'I · The Quiet Signal',location:'Harrow Exchange · Midtown',category:'sniper-investigation',difficulty:'standard',environment:'harrow-rooftops',artwork:null,rewards:[],playable:false,objectives:[
    {id:'intel',text:'Investigate the signal source',on:{kind:'interact',subject:'signal-terminal'},checkpoint:true},
    {id:'identify',text:'Identify the witness',requires:['intel'],on:{kind:'identify',subject:'witness'}},
    {id:'resolve',text:'Resolve the contract',requires:['identify'],on:{kind:'resolve',subject:'contract'}},
    {id:'extract',text:'Reach extraction',requires:['resolve'],on:{kind:'reach',subject:'extraction'}}]},
  {number:2,title:'NO ONE LEFT BEHIND',description:'Enter a closed warehouse and evacuate the captives.',chapter:'I · The Quiet Signal',location:'Ashline Freight',category:'hostage-rescue',difficulty:'challenging',environment:'ashline-warehouse',artwork:null,rewards:[],playable:false,objectives:[
    {id:'enter',text:'Enter the warehouse',on:{kind:'reach',subject:'warehouse'}},
    {id:'secure',text:'Secure the holding area',requires:['enter'],on:{kind:'clear',subject:'holding-area'}},
    {id:'release',text:'Release the captives',requires:['secure'],on:{kind:'interact',subject:'hostages'},checkpoint:true},
    {id:'evacuate',text:'Escort the captives out',requires:['release'],on:{kind:'escort',subject:'extraction'}}]},
  {number:3,title:'DEAD DROP',description:'Carry a package through a hostile pursuit to a confidential contact.',chapter:'I · The Quiet Signal',location:'East Causeway',category:'pursuit-delivery',difficulty:'challenging',environment:'east-causeway',artwork:null,rewards:[],playable:false,objectives:[
    {id:'package',text:'Collect the package',on:{kind:'interact',subject:'package'}},
    {id:'deliver',text:'Reach the contact with the package',requires:['package'],on:{kind:'deliver',subject:'contact'}}]},
  {number:4,title:'BLACKOUT',description:'Infiltrate a darkened facility and sabotage its relay before escaping.',chapter:'I · The Quiet Signal',location:'Vesper Relay',category:'infiltration-sabotage',difficulty:'expert',environment:'vesper-relay',artwork:null,rewards:[],playable:false,objectives:[
    {id:'infiltrate',text:'Enter the relay',on:{kind:'reach',subject:'relay'}},
    {id:'disable',text:'Disable the relay',requires:['infiltrate'],on:{kind:'sabotage',subject:'relay-core'},checkpoint:true},
    {id:'escape',text:'Escape the facility',requires:['disable'],on:{kind:'reach',subject:'extraction'}}]},
  {number:5,title:'LAST STAND',description:'Hold the extraction zone against escalating waves.',chapter:'I · The Quiet Signal',location:'Northline Depot',category:'defence-survival',difficulty:'expert',environment:'northline-depot',artwork:null,rewards:[],playable:false,objectives:[
    {id:'hold',text:'Survive the assault',on:{kind:'wave-cleared',subject:'northline'},count:3},
    {id:'extract',text:'Reach the extraction point',requires:['hold'],on:{kind:'reach',subject:'extraction'}}]},
];

export function missionSlot(number: number): MissionDefinition | null {
  if (!Number.isInteger(number) || number < 1 || number > CAMPAIGN_SLOTS) throw new Error('Invalid mission number.');
  return MISSION_DESIGNS.find(m=>m.number===number) || null;
}
