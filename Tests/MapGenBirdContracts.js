// Execute through RegenerateRandomMap.ps1, using either native JS runtime.
(function() {
    var file = new FileIO("mapgen_bird_contracts.json", false), checks = [];
    function check(ok, message) {
        if(!ok) throw new Error("Bird contract: " + message);
        checks.push(message);
    }
    try {
        OpenFodder.start();
        OpenFodder.createPhases(1, Scenario.Random);
        var c = Session.MapGenContext, birds = MapGen.Grammar.Birds;
        check(c.Materialized && c.LiveValidation.ok, "native map passes full live validation");
        var live = Map.getSpriteTypeCount(SpriteTypes.Bird_Left_CameraRespawn) + Map.getSpriteTypeCount(SpriteTypes.Bird_Right_CameraRespawn);
        var planned = c.GrammarPlan.spritePlan.birds;
        check(live === planned.length && live <= 2, "saved live birds match the capped plan");
        check(planned.length < 2 || MapGen.Grammar.Sprites.PointDistanceSquared(planned[0].point,planned[1].point)>=400,
            "native terrain projection preserves airborne spacing");
        check(Map.getSpriteTypeCount(SpriteTypes.Bird_Left_Wraparound) === 0, "wraparound bird type is absent");

        var variants = [[0,0,true],[0,1,true],[1,0,true],[2,0,true],
            [0,2,false],[1,1,false],[2,1,false],[3,0,false],[4,0,false],[5,0,false],[6,0,false]];
        for(var v = 0; v < variants.length; ++v) {
            var variant = variants[v], probe = {Width:96,Height:96,Seed:0,
                Profile:{TerrainType:variant[0],TerrainTypeSub:variant[1]}};
            var counts = [0,0,0], valid = true, repeatable = true, directions = {};
            for(var seed = 0; seed < 300; ++seed) {
                probe.Seed = seed;
                probe.Random = MapGen.Random.CreateSeeded(seed);
                var kept = {spriteType:24,id:"keep"};
                var out = {decor:[kept,{spriteType:19},{spriteType:66},{spriteType:67}]};
                birds.Apply(probe,out);
                var added = out.birds;
                valid = valid && out.decor.length === 1 && out.decor[0] === kept && added.length <= 2 &&
                    probe.Random.Int(0,99999) === MapGen.Random.CreateSeeded(seed).Int(0,99999);
                for(var i=0;i<added.length;++i) {
                    var p=added[i];
                    valid = valid && (p.spriteType===66 || p.spriteType===67) && p.kind==="ambient_bird" &&
                        p.point.x>=3 && p.point.y>=3 && p.point.x<93 && p.point.y<93;
                    directions[p.spriteType]=true;
                }
                if(added.length===2) valid = valid && MapGen.Grammar.Sprites.PointDistanceSquared(added[0].point,added[1].point)>=400;
                ++counts[added.length];
                var first=JSON.stringify(out);
                birds.Apply(probe,out);
                repeatable = repeatable && first===JSON.stringify(out);
            }
            check(valid && repeatable,"variant "+variant[0]+"/"+variant[1]+" preserves RNG, other decor, bounds, separation and replay");
            check(variant[2] ? counts[0]>80 && counts[0]<160 && counts[1]>100 && counts[2]>10 && counts[2]<50 && directions[66] && directions[67] : counts[0]===300,
                "variant "+variant[0]+"/"+variant[1]+" has sparse supported birds or none");
        }
        var small = {Width:40,Height:40,Seed:0,Profile:{TerrainType:0,TerrainTypeSub:0}}, capped=true;
        for(var s=0;s<300;++s) {
            small.Seed=s;
            var outSmall={decor:[]}; birds.Apply(small,outSmall);
            capped=capped && outSmall.birds.length<=1;
        }
        check(capped,"small maps never acquire a pair");
        small.GameMode=MapGen.Context.GameModes.Multiplayer();
        var multiplayer={decor:[{spriteType:66}]}; birds.Apply(small,multiplayer);
        check(multiplayer.decor.length===0 && multiplayer.birds.length===0,"multiplayer has no campaign ambience");
        file.writeLine(JSON.stringify({ok:true,checks:checks.length,birds:live}));
    } finally { file.close(); }
})();
