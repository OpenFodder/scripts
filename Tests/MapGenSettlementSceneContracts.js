// Run on an eligible Ice or Jungle campaign through the native executable.
(function() {
    var file = new FileIO("mapgen_settlement_scene_contracts.json",false), checks = [];
    function check(ok,message) {
        if(!ok) throw new Error("Settlement scene contract: " + message);
        checks.push(message);
    }
    try {
        OpenFodder.start();
        OpenFodder.createPhases(1,Scenario.Random);
        var c = Session.MapGenContext, I = MapGen.Integration, plan = c.GameplayPlan;
        check(c.Materialized && c.LiveValidation.ok,"native campaign passes live validation");
        var expected = I.FlattenBuildings(I.CampaignBuildingRequirements(c)).length;
        var enemies = plan.entries.filter(function(e) { return e.purpose === "enemy"; });
        check(enemies.length === expected,"composition preserves the campaign's building request");
        check(plan.entries.length === plan.required && c.LiveStructurePlacements.length === plan.required,
            "planned and live building totals contain no decorative additions");
        var gap = c.MissionLayout.minSpacing, separated = gap >= 12;
        for(var a=0;a<plan.entries.length;++a) for(var b=a+1;b<plan.entries.length;++b)
            separated = separated && I.RectDistance(plan.entries[a].candidate.rect,
                plan.entries[b].candidate.rect) >= gap;
        check(separated,"every generated building retains the full mission footprint gap");
        var complete = true, reserved = true, purposes = true;
        for(var i = 0; i < plan.entries.length; ++i) {
            var entry = plan.entries[i], site = entry.candidate;
            complete = complete && entry.committed && !!site.accessPoint;
            purposes = purposes && (entry.purpose === "enemy" || entry.purpose === "civilian_home");
            for(var y = site.rect.minY; y <= site.rect.maxY; ++y)
                for(var x = site.rect.minX; x <= site.rect.maxX; ++x)
                    reserved = reserved && !!(MapGen.Layout.Reservations.At(c,x,y)&MapGen.Layout.Reservations.FLOOR);
        }
        check(complete && reserved,"all buildings have committed footprints and planned approaches");
        check(purposes,"buildings serve campaign roles rather than filling empty scenery");
        check(I.ValidateLiveStructureTiles(c).ok && I.ValidateLiveStructureSprites(c).ok,
            "building tiles and sprites survive final native materialization");
        var beach = {Profile:{TerrainType:Terrain.Types.Jungle,TerrainTypeSub:1}};
        check(!I.StructureInfo({building:"hut",sprite:"soldier"},beach),"unsupported beach hut art stays disabled");
        var probe = {Width:40,Height:40,Seed:11,Profile:{SceneForests:true}};
        var rect = {minX:15,minY:15,maxX:18,maxY:18};
        var clear = {minX:14,minY:13,maxX:19,maxY:19};
        function setting(treeX) {
            var rows = [];
            for(var y=0;y<40;++y) {
                rows[y]=[];
                for(var x=0;x<40;++x) rows[y][x] = x>=treeX && x<treeX+3 && y>=12 && y<=20 ? 1 : 0;
            }
            return MapGen.Layout.BuildingTerrain.Context(probe,
                {woodlandSAT:I.BuildStructureSAT(rows,40,40)},rect,clear,0).score;
        }
        check(setting(21)>setting(24),"site scoring prefers a close tree edge over distant background cover");
        check(setting(15)<setting(21),"site scoring penalizes destroying the woodland under a footprint");
        check(setting(20)<setting(21),"trees erased by the dry buffer are not rewarded as surviving cover");
        check(setting(26)===0,"offscreen woodland cannot attract a building");
        var BT=MapGen.Layout.BuildingTerrain,thin=[],narrow=[],body=[];
        probe.Profile.TerrainType=Terrain.Types.Ice;
        for(var y=0;y<40;++y) {thin[y]=[];narrow[y]=[];body[y]=[];
            for(var x=0;x<40;++x) {
                thin[y][x]=x===23 && y>=10 && y<=21 ? 1 : 0;
                narrow[y][x]=x>=22 && x<=25 && y>=10 && y<=21 ? 1 : 0;
                body[y][x]=x>=22 && x<=27 && y>=10 && y<=21 ? 1 : 0;
            }
        }
        function supported(rows) {
            var sat=I.BuildStructureSAT(rows,40,40);
            return BT.Context(probe,{woodlandSAT:sat,woodlandCoreSAT:BT.SupportedWoodland(probe,sat)},rect,clear,0);
        }
        check(supported(thin).setting==="open" && supported(body).setting==="woodland_edge",
            "ice scenery needs surviving canopy depth rather than a one-cell fringe");
        check(supported(narrow).setting==="open",
            "a narrow ice remnant without room for canopy and trunk transitions is not a woodland setting");
        var landmarks=MapGen.Layout.Landmarks,entrance={kind:"woodland_entrance"};
        check(!landmarks.Visible(entrance,supported(thin)) && landmarks.Visible(entrance,supported(body)),
            "a coarse woodland landmark cannot recover scenery credit for unsupported canopy");
        check(!landmarks.Visible({kind:"shore"},supported(body)),
            "woodland scenery cannot validate a misplaced shore landmark");
        function waterSetting(corner, actual) {
            var rows=[],empty=[];
            for(var y=0;y<40;++y) {rows[y]=[];empty[y]=[];
                for(var x=0;x<40;++x) {
                    rows[y][x]=corner ? x>=6 && x<=9 && y>=9 && y<=11 ? 1 : 0 :
                        x>=23 && x<=25 && y>=10 && y<=21 ? 1 : 0;
                    empty[y][x]=0;
                }
            }
            var sat=I.BuildStructureSAT(rows,40,40);
            return BT.Context(probe,{waterSAT:sat,scenicWaterSAT:actual ? sat :
                I.BuildStructureSAT(empty,40,40)},rect,clear,0);
        }
        check(waterSetting(true,true).water===0 && waterSetting(false,true).water>0,
            "a visible coast across the screen outranks a twelve-cell corner sliver");
        check(waterSetting(false,false).water===0,
            "shore protection padding cannot substitute for visible water");
        var coast=MapGen.Context.Create({Seed:19312,ProfileName:"grammar_beach",Overrides:{
            Width:40,Height:40,AspectRatioPalette:[],VisualComposition:"forest_bank"}});
        for(var y=10;y<=21;++y) for(var x=23;x<=25;++x) coast.Layers.coast[x][y]=1;
        coast.Layers.riverBank[7][10]=1;
        var beachGeometry=MapGen.Layout.BuildingSites.Prepare(coast);
        check(I.StructureSATSum(beachGeometry.scenicWaterSAT,40,40,23,10,25,21)===36 &&
            I.StructureSATSum(beachGeometry.scenicWaterSAT,40,40,7,10,7,10)===0,
            "authored beach sand counts as coastal scenery while inland bank reservations do not");
        var shore={kind:"shore",x:16,y:16},point={x:16,y:16};
        check(landmarks.Score(shore,point,{water:240})<landmarks.Score(shore,point,{water:800}) &&
            landmarks.Score(shore,point,{water:0})===0,
            "shore landmark credit grows with its visible setting instead of a binary windfall");
        probe.Layers={path:MapGen.Layers.Create(40,40,0)};
        var dense=[];
        for(var y=0;y<40;++y) {dense[y]=[];
            for(var x=0;x<40;++x) dense[y][x]=x>=8 && x<=30 && y>=8 && y<=32 ? 1 : 0;
        }
        var woodland=I.BuildStructureSAT(dense,40,40),original={woodlandSAT:woodland,
            woodlandCoreSAT:BT.SupportedWoodland(probe,woodland)};
        var adjacent=BT.ForEntries(probe,original,[{candidate:{rect:rect,clearance:clear}}]);
        check(I.StructureSATSum(adjacent.woodlandSAT,40,40,15,15,18,18)===0 &&
            I.StructureSATSum(original.woodlandSAT,40,40,15,15,18,18)===16,
            "neighbouring clearings are excluded without mutating the shared forest proposal");
        var cut={minX:6,minY:15,maxX:9,maxY:18},cutClear={minX:5,minY:13,maxX:10,maxY:19};
        var shared=BT.Surroundings(probe,adjacent,cut,cutClear);
        check(shared.sharedLost>0,"a new clearing accounts for woodland visible from an existing building");
        var withPenalty=BT.Context(probe,adjacent,cut,cutClear,0).score;
        delete adjacent.sharedWoodlandSAT;delete adjacent.terrainSites;
        check(withPenalty<BT.Context(probe,adjacent,cut,cutClear,0).score,
            "removing another building's surviving backdrop reduces candidate rank");
        check(BT.ForEntries(probe,original,[])===original,
            "backtracking to an empty plan restores the original scenery geometry");
        var padding=I.BuildStructureSAT(body,40,40);
        check(BT.Context(probe,{cliffSAT:padding,cliffArtSAT:BT.CliffArt(probe)},rect,clear,0).setting==="open",
            "unpainted cliff clearance is not counted as visible cliff art");
        check(!landmarks.Visible({kind:"cliff_pass"},
            BT.Context(probe,{cliffSAT:padding,cliffArtSAT:BT.CliffArt(probe)},rect,clear,0)),
            "cliff-pass bonuses exclude invisible protection padding");
        probe.Cliffs=[{triplets:[{x:22,y:12,tileId:140},{x:23,y:12,tileId:140},{x:24,y:12,tileId:140},
            {x:22,y:13,tileId:160},{x:23,y:13,tileId:160},{x:24,y:13,tileId:160}]}];
        check(BT.Context(probe,{cliffArtSAT:BT.CliffArt(probe)},rect,clear,0).setting==="cliff_foot",
            "visible planned cliff strips still attract cliff-foot sites");
        check(landmarks.Visible({kind:"cliff_foot"},BT.Context(probe,{cliffArtSAT:BT.CliffArt(probe)},rect,clear,0)),
            "visible cliff art still supports a cliff landmark");
        function bridgeSetting(bridgeY) {
            var rows=[];
            for(var y=0;y<40;++y) {
                rows[y]=[];
                for(var x=0;x<40;++x) rows[y][x]=y===bridgeY && x>=14 && x<=19 ? 1 : 0;
            }
            return MapGen.Layout.BuildingTerrain.Context(probe,
                {bridgeSAT:I.BuildStructureSAT(rows,40,40)},rect,clear,0);
        }
        var front=bridgeSetting(27), behind=bridgeSetting(6);
        check(front.setting==="bridge_approach" && front.score>behind.score,
            "objectives prefer a bridge in front of the doorway over an equally near bridge behind");
        check(landmarks.Visible({kind:"bridgehead"},front) && !landmarks.Visible({kind:"bridgehead"},behind),
            "bridge landmark bonuses follow the actual doorway approach");
        var labelsValid=true,geometry=c.SettlementTerrainGeometry;
        for(var i=0;i<plan.entries.length;++i) {
            var site=plan.entries[i].candidate;
            if(site.landmark) labelsValid=labelsValid && landmarks.Visible(site.landmark,
                BT.Context(c,geometry,site.rect,site.clearance,site.settlementLot.camp,site.waterClearance));
        }
        check(labelsValid,"native building landmark labels retain their required terrain setting");
        probe.Profile.SceneForests=false;
        check(MapGen.Layout.BuildingTerrain.Context(probe,{},rect,clear,0).score===0,
            "legacy profiles retain their original building scores");
        var ice=MapGen.Context.Create({Seed:19311,ProfileName:"grammar_ice",Overrides:{
            Width:80,Height:72,AspectRatioPalette:[],VisualComposition:"forest_clearings"}});
        var S=MapGen.Layout.SettlementTerrain,R=MapGen.Layout.Reservations;
        var building={rect:{minX:30,minY:30,maxX:33,maxY:32},
            clearance:{minX:29,minY:28,maxX:34,maxY:33},waterClearance:3,
            settlementLot:{camp:0},accessPoint:{x:31,y:33},terrainShelterSide:1};
        ice.Anchors={};ice.CriticalPoints=[];
        ice.GameplayPlan={policy:"open",entries:[{candidate:building}]};
        ice.SettlementPlan={camps:[{id:0,yards:[],lanes:[],shelter:null}]};
        var clearing=MapGen.Layout.SceneClearings;
        var outlines={}, clearanceOK=true, exactRows=true, sideTrees=0;
        for(var seed=19311;seed<19323;++seed) {
            var courtyard=clearing.Outline({Seed:seed,Profile:ice.Profile,SettlementPlan:{}},building);
            outlines[JSON.stringify(courtyard.front)]=true;
            var rows=clearing.Rows(courtyard), cells={};
            for(var ri=0;ri<rows.length;++ri) for(var x=rows[ri].minX;x<=rows[ri].maxX;++x)
                cells[x+":"+rows[ri].y]=true;
            for(var y=23;y<=43;++y) for(var x=23;x<=42;++x) {
                var inside=clearing.Contains(courtyard,x,y);
                if(x>=27 && x<=36 && y>=27 && y<=35 && !inside) clearanceOK=false;
                if(!!cells[x+":"+y]!==inside) exactRows=false;
            }
            if(!clearing.Contains(courtyard,building.rect.minX-3,building.rect.maxY+5)) ++sideTrees;
        }
        check(clearanceOK,"varying forecourts preserve the complete mandatory apron");
        check(exactRows,"site scoring and woodland carving use identical courtyard scanlines");
        check(Object.keys(outlines).length===12 && sideTrees>=10,
            "forecourts vary without clearing a full-width rectangle beside each entrance");
        R.Rect(ice,{minX:27,minY:27,maxX:36,maxY:35},R.BUFFER);
        R.Rect(ice,building.rect,R.CLEAR|R.FLOOR);
        MapGen.Layout.SceneClearings.Apply(ice);
        var water=[],cliff=[];
        for(var y=0;y<ice.Height;++y) {water[y]=[];cliff[y]=[];
            for(var x=0;x<ice.Width;++x) {water[y][x]=0;cliff[y][x]=0;}}
        var geometry={water:water,cliff:cliff,terrainSites:{temporary:true}};
        var options=S.IceShelterOptions(ice,geometry,building),bounded=options.length>0 && options.length<=54;
        for(var i=0;i<options.length;++i) {
            var box=options[i],area=box.rows ? box.rows.join("").split("1").length-1 :
                (box.maxX-box.minX+1)*(box.maxY-box.minY+1)-4;
            bounded=bounded && area<=51 && box.maxX-box.minX>=4 && box.maxY-box.minY>=4;
        }
        check(bounded,"ice shelter search keeps complete shapes within the existing cell and candidate budgets");
        check(JSON.stringify(options)===JSON.stringify(S.IceShelterOptions(ice,geometry,building)),
            "ice shelter ranking is deterministic");
        var choices={},sources={},savedSeed=ice.Seed;building.terrainShelterSide=null;
        for(var seed=19311;seed<19327;++seed) {
            ice.Seed=seed;
            var variants=S.IceShelterOptions(ice,geometry,building),first=variants[0];
            choices[first.minX+":"+first.minY]=true;
            for(var v=0;v<variants.length;++v) if(variants[v].source) {
                sources[variants[v].source]=true;
                bounded=bounded && variants[v].rows.join("").split("1").length-1<=51;
            }
        }
        ice.Seed=savedSeed;building.terrainShelterSide=1;
        check(Object.keys(choices).length>1,"equally suitable ice shelters vary by seed instead of always using the left side");
        check(Object.keys(sources).length===3 && bounded,"all three original ice outlines fit the source-cell budget across seeds");
        S.Build(ice,geometry);
        var camp=ice.SettlementPlan.camps[0];
        check(camp.shelters.length===1,"a building still receives at most one shelter grove");
        check(!geometry.terrainSites,"completed layout releases its temporary site-score cache");
        var shelter=camp.shelters[0],visible=0,protectedClear=true,maskMatches=true;
        for(var y=shelter.minY;y<=shelter.maxY;++y) for(var x=shelter.minX;x<=shelter.maxX;++x) {
            if(shelter.rows) maskMatches=maskMatches && !!ice.Layers.blocked[x][y]===
                (shelter.rows[y-shelter.minY].charAt(x-shelter.minX)==="1");
            if(x>=22 && x<=40 && y>=25 && y<=37 && ice.Layers.blocked[x][y]) ++visible;
            if(R.BlocksCover(ice,x,y)) protectedClear=false;
            ice.Layers.blocked[x][y]=0;
        }
        check(visible>=10 && protectedClear,"a nearby shelter frames the building without touching its reserved apron");
        check(maskMatches,"shelter stamping preserves the authored outline instead of filling its bounding box");
        var px=shelter.minX,py=shelter.minY,before=JSON.stringify(ice.Layers.blocked);
        ice.Layers.water[px][py]=1;
        check(S.ApplyShelters(ice)===0 && JSON.stringify(ice.Layers.blocked)===before,
            "one wet cell rejects shelter restoration atomically");
        ice.Layers.water[px][py]=0;R.Rect(ice,{minX:px,minY:py,maxX:px,maxY:py},R.CLEAR|R.ROUTE);
        check(S.ApplyShelters(ice)===0 && JSON.stringify(ice.Layers.blocked)===before,
            "later route clearance prevents the shelter from being restored");
        file.writeLine(JSON.stringify({ok:true,checks:checks.length,buildings:plan.required}));
    } finally { file.close(); }
})();
