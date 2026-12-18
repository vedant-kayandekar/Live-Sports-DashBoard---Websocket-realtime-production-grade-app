import { Router } from 'express'
import { createMatchSchema, listMatchesQuerySchema } from '../validation/matches.js';
import {matches} from '../db/schema.js';
import { db } from '../db/db.js'
import { getMatchStatus } from '../utils/match-status.js'
import { desc , eq } from 'drizzle-orm';

export const matchRouter = Router();

const MAX_LIMIT = 100;

matchRouter.get('/', async (req,res)=> {
    const parsed = listMatchesQuerySchema.safeParse(req.query);
    
    if(!parsed.success){
        return res.status(400).json({error: "Invalid Payload", details: parsed.error.issues });
    }

    const limit = Math.min(parsed.data.limit ?? 50, MAX_LIMIT);

    try {
        const data = await db
            .select()
            .from(matches)
            .orderBy((desc(matches.createdAt)))
            .limit(limit)

        res.json({ data })

    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch data'});
    }
})

matchRouter.post('/', async (req,res) => {
    const parsed = createMatchSchema.safeParse(req.body);

    if(!parsed.success){
        return res.status(400).json({error: "Invalid Payload", details: parsed.error.message });
    }

    try {
        const { startTime, endTime, homeScore, awayScore } = parsed.data;
        const [event] = await db.insert(matches).values({
            ...parsed.data,
            startTime: new Date(startTime),
            endTime: new Date(endTime),
            homeScore: homeScore ?? 0,
            awayScore: awayScore ?? 0,
            status : getMatchStatus(startTime, endTime),
        }).returning();

        if(res.app.locals.broadcastMatchCreated){
            res.app.locals.broadcastMatchCreated(event);
        }

        res.status(201).json({ data: event });

    } catch (error) {
        res.status(500).json({error: 'Failed to create match',details: parsed.error.message});
    }
})


















// timepasssss practice done worked
// matchRouter.patch('/:id/score', async (req, res) => {
//     const { id } = req.params;
//     const { homeScore, awayScore } = req.body;

//     if (homeScore === undefined && awayScore === undefined) {
//         return res.status(400).json({
//             error: 'Provide homeScore or awayScore'
//         });
//     }

//     try {
//         const [event] = await db.update(matches)
//             .set({
//                 ...(homeScore !== undefined && { homeScore }),
//                 ...(awayScore !== undefined && { awayScore }),
//             })
//             .where(eq(matches.id, id))
//             .returning();

//         if (!event) {
//             return res.status(404).json({
//                 error: 'Match not found'
//             });
//         }

//         if (res.app.locals.homeScoreChanged) {
//             res.app.locals.homeScoreChanged(event);
//         }

//         res.status(200).json({ data: event });

//     } catch (error) {
//         console.error('Update Match Error:', error);

//         res.status(500).json({
//             error: 'Failed to update match',
//             details: error.message
//         });
//     }
// });
