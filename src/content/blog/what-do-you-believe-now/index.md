---
title: "What do you believe now?"
description: What Bayesian statistics can do for a psychology experiment, and what it leaves to you.
pubDate: 2026-12-23
tags: [Notes, Statistics]
---

The experiment is over, and the p-value is .03. So there's a 97% chance the effect is real?

No. A p-value tells you how rare data at least this extreme would be **if there were no effect**. The question we usually care about runs the other way: **now that I've seen these data**, what should I think about the effect?

Bayesian statistics takes on that question directly.

> posterior ∝ likelihood × prior

- The **prior** is what seemed plausible before the data.
- The **likelihood** says how well each possible value predicts the data you got.
- The **posterior** is what seems plausible now.

Most experiments in psychology ask one of two things: does it work, and why? Here is one experiment that asks both.

## Read it again, or try to remember it?

Students read a short text. Half of them then read it again. The other half put it away and try to recall it. Who remembers more?

Chance decides who does what, and each student takes one final test, either after five minutes or after a week. The numbers are made up, but the pattern is a well-known one, called the testing effect ([Roediger & Karpicke, 2006](https://doi.org/10.1111/j.1467-9280.2006.01693.x)).

| Correct | 5 minutes | 1 week |
|---|---|---|
| Read again | 80% | 40% |
| Recalled | 75% | 60% |

## Does it work, and by how much?

Look at the one-week column. Recalling wins by 20 points, with a standard error of 5.

Say that before the study, you expected a difference somewhere around zero, give or take 10 points. That's your prior: a normal distribution with mean 0 and standard deviation 10.

Now combine the two. Each side gets a weight equal to its precision, which is 1 divided by its variance:

- prior: 1/10² = 1/100
- data: 1/5² = 1/25

The data are four times as precise, so they get four times the weight:

> 0 × 0.2 + 20 × 0.8 = **16 points**

The posterior is centered on 16, with a 95% interval from about 7 to 25. The answer isn't just "significant". It's "probably a sizeable benefit, and here's how unsure I still am".

## Why does it work?

A difference at one week can't settle this, because more than one story ends that way. Here are two:

- **A. Better learning.** Recalling put more into memory in the first place.
- **B. Slower forgetting.** Both groups started out about the same, but one lost less.

To compare them, turn each story into a prediction. Suppose memory fades along a simple curve:

> p = a × exp(−b × time)

Here *p* is the chance of a correct answer, *a* is how much was there at the start, and *b* is how fast it fades. The number of correct answers then follows a binomial distribution with that *p*. Now the stories are easy to tell apart. In A, the groups differ in *a*. In B, they differ in *b*.

That step, **turning a hypothesis into a likelihood**, is where the psychology gets into the statistics.

If A were true, the recall group should already be ahead after five minutes. It isn't. And over the week, the rereaders kept 40 of their 80 points, or half. The recallers kept 60 of their 75, or 80%. That looks like B. A full analysis would fit both models, check how well each one predicts the data, and give you a posterior for the difference in *b*.

It wouldn't be the end of the story. "Slower forgetting" raises the next question: slower *why*? But that's a better question than the one you started with.

## What Bayes won't do for you

It won't tell you what caused what. In this experiment, that was the job of random assignment.

It won't hide your assumptions, either. A different prior can lead to a different conclusion, so it's worth trying more than one. And if every model you compare is wrong, the winner is only the least wrong of the bunch.

So the work is shared. **The experiment supports the cause. The model spells out the why. Bayes tells you how far to believe it.**
