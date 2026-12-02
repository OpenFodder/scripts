// Material fitting runs in the game's native JS hosts, including atlas data.
(function() {
    var file=new FileIO("mapgen_grass_region_contracts.json",false), checks=[], samples=[];
    function check(ok,message) {
        if(!ok) throw new Error("Grass region contract: "+message);
        checks.push(message);
    }
    function context(seed) {
        var p=MapGen.Profiles.Resolve("grammar_jungle",{Width:60,Height:48,AspectRatioPalette:[],
            VisualComposition:"forest_clearings"},MapGen.Random.CreateSeeded(seed));
        var c=MapGen.Context.Create({Seed:seed,Profile:p,GameMode:MapGen.Context.GameModes.Campaign()});
        var tiles=MapGen.Layers.Create(c.Width,c.Height,123);
        c.Map={TileGet:function(x,y){return tiles[x][y];},TileSet:function(x,y,t){tiles[x][y]=t;}};
        c.RenderedMap={Tiles:tiles};
        return c;
    }
    try {
        OpenFodder.start();OpenFodder.createPhases(1,Scenario.Random);
        check(Session.MapGenContext.LiveValidation.ok,"native map is live-valid");
        var G=MapGen.Terrain.GrassRegions, R=MapGen.Layout.Reservations;
        var a=context(19283), b=context(19283), base=G.Mask(a);
        check(G.Enabled(a),"current jungle scene uses coherent materials");
        check(JSON.stringify(base)===JSON.stringify(G.Mask(b)),"same-seed field replays exactly");
        a.Layers.path[20][20]=1; a.Layers.keepClear[20][20]=1;
        a.Layers.occupied[20][20]="enemy_patrol";
        check(JSON.stringify(base)===JSON.stringify(G.Mask(a)),
            "mobile actors and protected walkable routes do not punch holes into grass");
        var chars=MapGen.Layers.Create(7,7,"+"), edge=G.Tiles(18,chars,7,7), filled=true;
        for(var y=0;y<7;++y) for(var x=0;x<7;++x) if(edge[x][y]!==0) filled=false;
        check(filled,"a material may continue to all four map boundaries without a dark frame");
        a.Layers.water[21][20]=1;
        R.Rect(a,{minX:25,minY:16,maxX:30,maxY:21},R.FLOOR|R.DETAIL|R.DRY);
        a.Map.TileSet(36,26,84);
        var layerBefore=JSON.stringify(a.Layers), reservationBefore=JSON.stringify(a.GameplayReservations);
        var report=G.Commit(a), protectedOK=true;
        for(var y=16;y<=21;++y) for(var x=25;x<=30;++x) if(a.Map.TileGet(x,y)!==123) protectedOK=false;
        check(protectedOK && a.Map.TileGet(21,20)===123 && a.Map.TileGet(36,26)===84,
            "wet cells, reserved structure art and existing detail remain untouched");
        check(JSON.stringify(a.Layers)===layerBefore && JSON.stringify(a.GameplayReservations)===reservationBefore,
            "material painting does not mutate gameplay terrain or reservations");
        var light=null;
        for(var y=0;y<a.Height;++y) for(var x=0;x<a.Width;++x)
            if(a.Map.TileGet(x,y)===0) light={x:x,y:y};
        check(!!light && !MapGen.Terrain.SurfaceDetail.Eligible(a,a.RenderedMap.Tiles,light.x,light.y),
            "dark-backed small detail cannot overwrite light material");
        var floor=context(19283), plainMask=G.Mask(floor), point=null;
        for(var y=8;y<floor.Height-8 && !point;++y) for(var x=8;x<floor.Width-8;++x) {
            var full=true;
            for(var dy=-3;dy<=3 && full;++dy) for(var dx=-3;dx<=3;++dx)
                if(plainMask.chars[x+dx][y+dy]!=="+") full=false;
            if(full) {point={x:x,y:y};break;}
        }
        check(!!point,"fixture contains room for a floor within a material region");
        R.Rect(floor,{minX:point.x,minY:point.y,maxX:point.x,maxY:point.y},R.FLOOR);
        var floorMask=G.Mask(floor);
        check(floorMask.chars[point.x][point.y]==="#" && floorMask.chars[point.x+1][point.y]==="+",
            "plain reserved floors remain intact without an extra dark rectangle around them");
        floor.Map.TileSet(point.x,point.y,84);
        check(G.Mask(floor).chars[point.x+1][point.y]==="#",
            "real foundation artwork still retains its dark-grass fitting margin");
        var results={}, coverages=[];
        for(var seed=4100;seed<4112;++seed) {
            var c=context(seed), field=G.Mask(c), tiles=G.Tiles(seed,field.chars,c.Width,c.Height), count=0;
            check(!!tiles,"complete atlas fit for seed "+seed);
            check(field.repairVisits<=c.Width*c.Height*5,"atlas repair work stays linear "+seed);
            for(var i=0;i<field.regions.length;++i) {
                check(field.regions[i].tiles>=24,"no tiny texture islands "+seed+"/"+i);
                count+=field.regions[i].tiles;
            }
            check(count>0 && count<c.Width*c.Height,"both grass materials survive "+seed+" ("+count+"/"+c.Width*c.Height+")");
            results[JSON.stringify(field.chars)]=true;coverages.push(count);
            samples.push({tiles:tiles,width:c.Width,height:c.Height,ice:false});
        }
        check(Object.keys(results).length===12,"all twelve independent seeds have distinct material shapes");
        b.Profile.NaturalJungleGround=false;
        check(!G.Enabled(b),"explicit legacy ground opt-out keeps its renderer");
        file.writeLine(JSON.stringify({ok:true,checks:checks.length,samples:samples,coverages:coverages}));
    } finally {file.close();}
})();
