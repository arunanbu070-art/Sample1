# Why TRIP.AI does not ship an LSTM

The brief allowed an optional LSTM "if the dataset structure and sample size support it". It does not:

* Rows are **daily aggregates** with no time of day. Each road has 277–860 records over 952 days, with gaps,
  so there are only 16 short, irregular sequences.
* Lag-1 correlation of traffic volume within a road is only about 0.34, and day-of-week / month effects are
  nearly flat (see the Dashboard charts). A recurrent model would have very little temporal signal to learn.
* The Random Forest and Linear Regression forecasters already include lag and rolling-window history features,
  and they do not beat a per-road historical mean by a meaningful margin (see `evaluation_report.json`).
  An LSTM trained on ~7k rows would most likely overfit rather than improve on that.

If an hourly, gap-free Bengaluru feed becomes available, a sequence model becomes worth trying: build sliding
windows per road (e.g. 24×7 hourly steps), train with a chronological split, and compare against the
existing baselines before deploying.
