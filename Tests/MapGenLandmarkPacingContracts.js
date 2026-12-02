// Native-host contracts for landmark fitting, route scenes and bank repair.
(function() {
    var file=new FileIO("mapgen_landmark_pacing_contracts.json",false),checks=[];
    function check(ok,message) {if(!ok) throw new Error("Landmark pacing: "+message);checks.push(message);}
    function context(seed,biome) {
        return MapGen.Context.Create({Seed:seed,ProfileName:biome || "grammar_jungle",
            Overrides:{Width:80,Height:72,AspectRatioPalette:[],VisualComposition:"forest_bank"}});
    }
    try {
        OpenFodder.start(); OpenFodder.createPhases(1,Scenario.Random);
        var generated=Session.MapGenContext;
        check(generated.Materialized && generated.LiveValidation.ok,"one real campaign remains live-valid");
        var I=MapGen.Integration,R=MapGen.Layout.Reservations,E=MapGen.Intent;
        var c=context(98111),route=[];
        c.RegionalPlan={forestShape:"bank",regions:[{point:{x:12,y:54}},{point:{x:65,y:54}}]};
        for(var x=5;x<75;++x) {
            route.push({x:x,y:25});c.Layers.path[x][25]=1;c.Layers.keepClear[x][25]=1;
        }
        c.Paths=[{points:route}];
        var layersBefore=JSON.stringify(c.Layers);
        var plan=MapGen.Layout.RouteScenes.Prepare(c);
        check(plan.shoulders.length>0 && plan.rooms.length>0,"a transit plans both enclosure and open pauses");
        check(plan.shoulders.length<=2 && plan.rooms.length<=2 && plan.candidates<=512,"route planning obeys scene and work limits");
        check(JSON.stringify(c.Layers)===layersBefore,"early route preferences do not mutate water or collision layers");
        var saved=JSON.stringify(plan);c.RouteScenes=null;
        check(JSON.stringify(MapGen.Layout.RouteScenes.Prepare(c))===saved,"route planning replays exactly");
        var field=MapGen.Layout.SceneForests.Field(c),routeClear=true;
        for(var x=5;x<75;++x) if(field[25*c.Width+x]) routeClear=false;
        check(routeClear,"woodland enclosure leaves the actual route floor clear");
        var separated=true;
        for(var a=0;a<plan.rooms.length;++a) for(var b=0;b<plan.shoulders.length;++b) {
            var dx=plan.rooms[a].x-plan.shoulders[b].x,dy=plan.rooms[a].y-plan.shoulders[b].y;
            if(dx*dx+dy*dy<100) separated=false;
        }
        check(separated,"open pauses and woodland shoulders occupy different route spaces");
        var crowded=context(98116);
        crowded.RegionalPlan={regions:[{point:{x:9,y:16}}]};crowded.Paths=[];
        for(var i=0;i<30;++i) crowded.Paths.push({points:route});
        check(MapGen.Layout.RouteScenes.Prepare(crowded).candidates===512,"one-sided exclusions cannot overflow the route candidate budget");
        var scene=context(98112),rect={minX:30,minY:30,maxX:33,maxY:33};
        var site={rect:rect,clearance:{minX:29,minY:28,maxX:34,maxY:35},waterClearance:3};
        scene.GameplayPlan={policy:"open",entries:[{candidate:site}]};
        scene._sceneForestField=new Float32Array(scene.Width*scene.Height);
        for(var i=0;i<scene._sceneForestField.length;++i) scene._sceneForestField[i]=1;
        scene.RegionalPlan={forestGeometry:{sourceMaskCells:scene._sceneForestField.length}};
        R.Rect(scene,rect,R.CLEAR|R.FLOOR);
        scene.Layers.water[38][32]=1;
        scene.Layers.owner[25][32]=MapGen.Layers.Owner.CLIFF;
        var shape=MapGen.Layout.SceneClearings.Outline(scene,site),contains=true;
        for(var y=27;y<=36;++y) for(var x=27;x<=36;++x)
            if(!MapGen.Layout.SceneClearings.Contains(shape,x,y)) contains=false;
        check(contains,"the organic outline contains the full mandatory apron and dry buffer");
        var compact=true,complete=true;
        for(var w=3;w<=8;++w) for(var buffer=0;buffer<=5;++buffer) {
            var sample={rect:{minX:30,minY:30,maxX:29+w,maxY:33},
                clearance:{minX:28,minY:26,maxX:31+w,maxY:35},waterClearance:buffer};
            var rounded=MapGen.Layout.SceneClearings.Outline(scene,sample),b=Math.max(2,buffer);
            var minX=Math.min(28,30-b),maxX=Math.max(31+w,29+w+b);
            var minY=Math.min(26,30-b),maxY=Math.max(35,33+b);
            for(var y=minY;y<=maxY;++y) for(var x=minX;x<=maxX;++x)
                if(!MapGen.Layout.SceneClearings.Contains(rounded,x,y)) complete=false;
            if(rounded.rx>(maxX-minX+1)*0.65) compact=false;
        }
        check(complete && compact,"rounded clearings retain mandatory corners without the old wide oval apron");
        MapGen.Layout.SceneClearings.Apply(scene);
        check(!(R.At(scene,38,32)&R.CLEAR) && !(R.At(scene,25,32)&R.CLEAR),"soft clearings preserve shoreline and cliff cells");
        check(!!(R.At(scene,31,31)&R.FLOOR) && !scene._sceneForestField[31*scene.Width+31],"mandatory floors remain reserved and leave the forest proposal");
        var count=0;
        for(var i=0;i<scene._sceneForestField.length;++i) count+=scene._sceneForestField[i]>0 ? 1 : 0;
        check(count===scene.RegionalPlan.forestGeometry.sourceMaskCells,"clearing subtraction keeps logical cover accounting exact");
        var outlineRows={},varied=false;
        for(var y=25;y<39;++y) {
            var width=0;for(var x=23;x<42;++x) if(R.At(scene,x,y)&R.CLEAR) ++width;
            if(width) outlineRows[width]=true;
        }
        check(Object.keys(outlineRows).length>=3,"optional clearing edges taper instead of repeating a rectangle");
        var landmark=context(98113),W=landmark.Width,H=landmark.Height;
        landmark.MissionLayout={targets:[{x:35,y:35,radius:22}]};
        landmark.IntentStyleContract={cliff:{crossing:{x:38,y:42}}};
        var water=[],cliff=[],woods=[];
        for(var y=0;y<H;++y) {water[y]=[];cliff[y]=[];woods[y]=[];
            for(var x=0;x<W;++x) {water[y][x]=0;cliff[y][x]=0;woods[y][x]=0;}}
        var geometry={waterSAT:I.BuildStructureSAT(water,W,H),cliffSAT:I.BuildStructureSAT(cliff,W,H),
            woodlandSAT:I.BuildStructureSAT(woods,W,H)};
        MapGen.Layout.Landmarks.Prepare(landmark,geometry);
        var preferred=MapGen.Layout.Landmarks.ForTarget(landmark,geometry,landmark.MissionLayout.targets[0],0);
        check(preferred && preferred.kind==="cliff_pass","an available cliff pass is selected before building lots");
        landmark.MissionLayout.targets[0].landmark=preferred;
        check(!!MapGen.Layout.Landmarks.Setting(landmark,{x:35,y:35},{camp:0,index:0}) &&
            !MapGen.Layout.Landmarks.Setting(landmark,{x:70,y:60},{camp:0,index:0}),"landmark labels apply only to nearby primary lot placements");
        landmark.Profile.SceneForests=false;
        check(MapGen.Layout.Landmarks.Prepare(landmark,geometry).length===0 && geometry.landmarks.length===0,
            "legacy profiles opt out without retaining stale landmark candidates");
        var bridge=context(98117);
        for(var y=0;y<H;++y) for(var x=0;x<W;++x) water[y][x]=x>=37 && x<=42 ? 1 : 0;
        for(var x=36;x<=43;++x) bridge.Layers.crossing[x][35]=1;
        geometry.waterSAT=I.BuildStructureSAT(water,W,H);
        var candidates=MapGen.Layout.Landmarks.Prepare(bridge,geometry),west=false,east=false;
        for(var i=0;i<candidates.length;++i) if(candidates[i].kind==="bridgehead") {
            west=west || candidates[i].x<37;east=east || candidates[i].x>42;
        }
        check(west && east,"a horizontal crossing offers dry landmark sites on both banks");
        var setting={kind:"bridgehead",x:29,y:30,feature:{x:36,y:35}};
        check(MapGen.Layout.Landmarks.Fits(setting,{x:29,y:30}) &&
            !MapGen.Layout.Landmarks.Fits(setting,{x:22,y:30}),"bridge scenery must remain within gameplay view of the actual building");
        bridge.MissionLayout={version:2,kind:"linked_camps",minSpacing:12,preferredSpacing:18,minSpanTiles:20,
            targets:[{x:29,y:30,radius:18,landmark:setting},{x:60,y:52,radius:18}]};
        var specs=I.FlattenBuildings(I.CampaignBuildingRequirements(generated));
        MapGen.Layout.Settlements.Prepare(bridge,[specs[0],specs[0],specs[0],specs[0]],"water");
        var first=bridge.SettlementPlan.camps[0].lots[0];
        check(first.x===29 && first.y===30,"camp layout keeps its primary building on the fitted landmark");
        bridge.MissionLayout.targets[1].proposed={x:50,y:50};
        MapGen.Layout.Settlements.Prepare(bridge,[specs[0],specs[0],specs[0],specs[0]],"water");
        var fitted=bridge.SettlementPlan.camps[1].lots[0];
        check(fitted.x===60 && fitted.y===52,
            "fitted primary sites remain anchored even without a named landmark");
        var settlement=MapGen.Layout.Settlements,primary={x:30,y:30,index:0};
        check(settlement.Score(primary,{x:33,y:34})===2200-5*180,
            "turning later lots leaves the primary landmark's placement preference unchanged");
        var camp=context(98118),lots=[{id:0,camp:0,index:0,x:30,y:30},
            {id:1,camp:0,index:1,x:50,y:30},{id:2,camp:0,index:2,x:40,y:15}];
        camp.SettlementPlan={camps:[{lots:lots}],lots:lots};
        var entries=[{candidate:{rect:{minX:29,minY:29,maxX:31,maxY:31},settlementLot:lots[0]}}];
        var planned=JSON.stringify(camp.SettlementPlan),later=settlement.Next(camp,entries),sameRadius=true;
        for(var i=0;i<later.alternatives.length;++i) {
            var p=later.alternatives[i],dx=p.x-30,dy=p.y-30;
            sameRadius=sameRadius && dx*dx+dy*dy===400;
        }
        check(later.alternatives.length===4 && sameRadius,
            "secondary lots offer four turns without shrinking the intended separation");
        check(settlement.Score(later,{x:50,y:30})>settlement.Score(later,{x:30,y:50}),
            "an equally suitable secondary lot keeps the planned orientation");
        var chosen=settlement.Resolve(later,{x:30,y:48});
        check(chosen.rotation===1 && chosen.x===30 && chosen.y===50 && !chosen.alternatives &&
            settlement.Score(later,{x:30,y:48})===2200-2*180-300,
            "site ranking and committed lot metadata agree on the selected orientation");
        entries.push({candidate:{rect:{minX:29,minY:49,maxX:31,maxY:51},settlementLot:chosen}});
        var third=settlement.Next(camp,entries);
        check(third.x===45 && third.y===40 && third.rotation===1 && !third.alternatives,
            "third lots retain the chosen camp arrangement instead of rotating independently");
        check(settlement.Score(third,{x:45,y:40})===2200,
            "a committed camp turn does not keep charging later buildings for rotating");
        entries.pop();
        check(JSON.stringify(settlement.Next(camp,entries))===JSON.stringify(later) &&
            JSON.stringify(camp.SettlementPlan)===planned,
            "backtracking restores orientation choices without mutating the shared camp plan");
        camp.Profile.SceneForests=false;
        var legacyLot=settlement.Next(camp,entries);
        check(legacyLot.x===50 && legacyLot.y===30 && !legacyLot.alternatives,
            "legacy opt-outs retain their original fixed lot arrangement");
        bridge.MissionLayout.targets[0].x=36;
        check(!MapGen.Layout.Landmarks.Setting(bridge,{x:43,y:30},{camp:0,index:0}),
            "successive district and lot offsets cannot drift away while retaining a landmark label");
        var river={Profile:{Name:"grammar_jungle",VisualComposition:"forest_bank",RiverChance:1}};
        check(MapGen.Layout.GameplayPlan.Policy(river)==="water","visual river landscapes plan water and crossings before buildings");
        river.Profile.VisualComposition=false;
        check(MapGen.Layout.GameplayPlan.Policy(river)==="open","legacy jungle keeps its previous terrain ordering");
        var beach=context(98115,"grammar_beach"),jungle=MapGen.Terrain.Smoothing.Jungle;
        var chars=MapGen.Layers.Create(beach.Width,beach.Height,jungle.Chars.ground);
        var tiles=MapGen.Layers.Create(beach.Width,beach.Height,123);
        beach.GrammarLiveTerrain={interiorWaterBodies:[{bounds:{minX:18,minY:18,maxX:28,maxY:30}}]};
        for(var y=20;y<=28;++y) for(var x=20;x<=24;++x) {
            chars[x][y]=jungle.Chars.water;tiles[x][y]=x===24 ? 381 : 297;
        }
        for(var y=21;y<28;++y) tiles[25][y]=y%2 ? 322 : 361;
        beach.Layers.path[25][24]=1;
        var originalChars=JSON.stringify(chars),protectedTile=tiles[25][24];
        var changed=jungle.RefineInteriorWaterJoins(beach,chars,tiles),plain=0;
        for(var y=21;y<28;++y) if(tiles[25][y]===123 || tiles[25][y]===124) ++plain;
        check(changed>0 && plain>=2,"complete water-side banks replace duplicate opposing shore pieces with plain land");
        check(JSON.stringify(chars)===originalChars && tiles[25][24]===protectedTile,"bank repair preserves semantic water geometry and protected route tiles");
        beach.Profile.SceneForests=false;
        check(jungle.RefineInteriorWaterJoins(beach,chars,tiles)===0,"legacy sub1 rendering remains unchanged");
        file.writeLine(JSON.stringify({ok:true,checks:checks.length}));
    } finally {file.close();}
})();
